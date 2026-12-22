/** Tipos do domínio. Datas são ISO 8601 em UTC, salvo quando o nome diz "local". */

export const PRIORIDADES = ['P1', 'P2', 'P3', 'P4'] as const;
export type Prioridade = (typeof PRIORIDADES)[number];

export const ESTADOS = ['disparado', 'em_atendimento', 'adiado', 'resolvido'] as const;
export type EstadoDoAlerta = (typeof ESTADOS)[number];

export const SEVERIDADES = ['critica', 'alta', 'media', 'baixa', 'informativa'] as const;
export type Severidade = (typeof SEVERIDADES)[number];

/** Contatos de uma pessoa. */
export const MEIOS_PESSOAIS = ['voz', 'sms', 'whatsapp', 'telegram', 'email', 'push'] as const;
export type MeioPessoal = (typeof MEIOS_PESSOAIS)[number];
/** Destinos de um grupo inteiro. */
export const MEIOS_DE_GRUPO = ['slack', 'teams', 'webhook'] as const;
export type MeioDeGrupo = (typeof MEIOS_DE_GRUPO)[number];
export type Meio = MeioPessoal | MeioDeGrupo;

export type Papel = 'administrador' | 'responsavel' | 'observador';
export type PapelNaEquipe = 'gestor' | 'responsavel';

export type Contato = { id: string; meio: MeioPessoal; valor: string; rotulo: string };
export type RegraPessoal = { aposMin: number; contatoId: string };
export type SilencioPessoal = { ativo: boolean; de: string; ate: string; modo: 'segurar' | 'baixa' };

export type Pessoa = {
  id: string; nome: string; email: string; papel: Papel; fuso: string; ativa: boolean;
  contatos: Contato[]; regrasAlta: RegraPessoal[]; regrasBaixa: RegraPessoal[]; silencio: SilencioPessoal;
};

export type Equipe = {
  id: string; nome: string; descricao: string; politicaId: string | null;
  membros: { pessoaId: string; papel: PapelNaEquipe }[];
  /** Nome do grupo no FeedSM que recebe o incidente. */
  grupoFeedsm: string;
};

export type Restricao = { dias: number[]; de: string; ate: string };
export type Camada = {
  id: string; nome: string; inicio: string; trocaHora: string; trocaDia: number;
  rotacao: 'diaria' | 'semanal' | 'horas'; cada: number; participantes: string[]; restricoes: Restricao[];
};
export type Escala = { id: string; nome: string; equipeId: string; fuso: string; camadas: Camada[] };
export type Substituicao = {
  id: string; escalaId: string; pessoaId: string; de: string; ate: string; motivo: string; criadaPorId: string; criadaEm: string;
};

export type Alvo = { tipo: 'escala' | 'pessoa' | 'equipe' | 'canal'; id: string };
export type Passo = { esperaMin: number; alvos: Alvo[] };
export type Politica = { id: string; nome: string; descricao: string; passos: Passo[]; repeticoes: number };

export type Manutencao = { id: string; de: string; ate: string; motivo: string };
export type Servico = {
  id: string; nome: string; descricao: string; equipeId: string; politicaId: string | null;
  prioridadePadrao: Prioridade; correlacionar: boolean; manutencoes: Manutencao[]; servicoFeedsm: string;
};

export const CAMPOS_DE_REGRA = ['titulo', 'descricao', 'recurso', 'servico', 'ambiente', 'severidade', 'ferramenta', 'origem', 'etiqueta'] as const;
export type CampoDeRegra = (typeof CAMPOS_DE_REGRA)[number];
export const OPERADORES = ['igual', 'diferente', 'contem', 'nao_contem', 'comeca', 'expressao', 'existe'] as const;
export type Operador = (typeof OPERADORES)[number];
export type Condicao = { campo: CampoDeRegra; chave: string; operador: Operador; valor: string };
export type Regra = {
  id: string; nome: string; ordem: number; ativa: boolean; juncao: 'todas' | 'qualquer'; condicoes: Condicao[];
  servicoId: string | null; equipeId: string | null; politicaId: string | null; prioridade: Prioridade | null;
  silenciar: boolean; abrirIncidente: boolean;
};

/** O formato único: todo conector converte para cá (RF-E04). */
export type Sinal = {
  situacao: 'disparado' | 'resolvido';
  chave: string; titulo: string; descricao: string; severidade: Severidade; prioridade: Prioridade | null;
  /** A ferramenta não disse a gravidade: vale o padrão do serviço (RF-R03). */
  semSeveridade: boolean;
  recurso: string; servico: string; ambiente: string; link: string; ocorridoEm: string | null;
  etiquetas: Record<string, string>;
};

/** Mapeamento do conector genérico: caminho com pontos para cada campo do sinal. */
export type Mapeamento = {
  lista: string; titulo: string; descricao: string; chave: string; severidade: string; situacao: string;
  valoresResolvido: string; recurso: string; servico: string; link: string;
};

export type Origem = {
  id: string; nome: string; conector: string; ativa: boolean; servicoId: string | null;
  mapeamento: Mapeamento | null; exigeToken: boolean; temAssinatura: boolean;
  /** Últimos caracteres do endereço, para a pessoa reconhecer. */
  final: string; sinalDeVidaMin: number | null; ultimoSinalEm: string | null; recebidos: number; criadaEm: string;
};

export type Canal = {
  id: string; nome: string; meio: Meio; ativo: boolean; equipeId: string | null;
  /** Só o que não é segredo: remetente, número de origem, nome do evento. */
  config: Record<string, string>; temSegredo: boolean; ultimoTeste: { em: string; ok: boolean; detalhe: string } | null;
};

export type Alerta = {
  id: string; numero: string; titulo: string; descricao: string; estado: EstadoDoAlerta; prioridade: Prioridade;
  severidade: Severidade; origemId: string | null; conector: string; chave: string; link: string;
  recurso: string; servicoOrigem: string; ambiente: string; etiquetas: Record<string, string>;
  servicoId: string | null; equipeId: string | null; politicaId: string | null; regraId: string | null;
  responsavelId: string | null; principalId: string | null; salaId: string | null;
  ciclo: number; cicloInicioEm: string; pausadoDesde: string | null; silenciado: 'regra' | 'manutencao' | 'geral' | null;
  adiadoAte: string | null; ocorrencias: number; ultimaOcorrenciaEm: string;
  criadoEm: string; atualizadoEm: string; assumidoEm: string | null; resolvidoEm: string | null;
  incidente: { numero: string; url: string } | null; enviadoAoFeedsm: boolean;
  /** Uma pessoa mandou avisar mesmo em manutenção ou silêncio geral. Vale até o próximo ciclo. */
  furaSilencio: boolean;
};

export type TipoDeEvento =
  | 'criado' | 'ocorrencia' | 'agrupado' | 'passo' | 'aviso_falhou' | 'esgotado' | 'assumido' | 'resolvido' | 'adiado'
  | 'reaberto' | 'escalado' | 'chamado' | 'prioridade' | 'nota' | 'silenciado' | 'retomado' | 'sala' | 'feedsm';
export type EventoDoAlerta = { id: string; alertaId: string; tipo: TipoDeEvento; em: string; autorId: string | null; texto: string };

export type SituacaoDoAviso = 'pendente' | 'enviando' | 'enviado' | 'falhou' | 'cancelado';
export type Aviso = {
  id: string; alertaId: string; ciclo: number; ordinal: number; pessoaId: string | null; canalId: string | null;
  contatoId: string | null; meio: Meio; destino: string; tentativa: number; situacao: SituacaoDoAviso;
  criadoEm: string; enviarApos: string; enviadoEm: string | null; erro: string;
};

export type AcaoDaSala = { id: string; texto: string; responsavelId: string | null; prazo: string; feita: boolean };
export type Sala = {
  id: string; titulo: string; estado: 'aberta' | 'encerrada'; link: string; comandanteId: string | null;
  criadaEm: string; criadaPorId: string; encerradaEm: string | null;
  notas: { id: string; em: string; autorId: string; texto: string }[];
  resumo: string; causa: string; acoes: AcaoDaSala[];
};

export type EnvioAoFeedsm = {
  id: string; alertaId: string; status: 'disparado' | 'resolvido'; tentativas: number; proximaEm: string;
  situacao: 'pendente' | 'enviado' | 'falhou'; erro: string; criadoEm: string;
};

export type Config = {
  organizacao: string; fuso: string; politicaPadraoId: string | null;
  reabrirEmMin: number; correlacaoMin: number; retencaoDias: number;
  silencioAte: string | null; silencioMotivo: string;
  feedsm: { ativo: boolean; url: string; prioridades: Prioridade[]; temCredencial: boolean; resolverJunto: boolean };
};
export type Pulso = { ultimoEm: string | null; avisos: number; falhas: number };

export type Estado = {
  pessoas: Pessoa[]; equipes: Equipe[]; escalas: Escala[]; substituicoes: Substituicao[]; politicas: Politica[];
  servicos: Servico[]; regras: Regra[]; origens: Origem[]; canais: Canal[]; alertas: Alerta[]; eventos: EventoDoAlerta[];
  avisos: Aviso[]; salas: Sala[]; envios: EnvioAoFeedsm[]; config: Config; pulso: Pulso;
};

/** O que o domínio não decide sozinho: a hora, quem pede e identificadores. */
export type Contexto = { agora: number; atorId: string | null; id: () => string; numero: () => string };

export const iso = (ms: number) => new Date(ms).toISOString();
/** Quantos alertas, dos mais novos, vão para a tela além dos abertos. */
export const TETO_DA_TELA = 1_000;
export const MINUTO = 60_000;
export const HORA = 60 * MINUTO;
export const DIA = 24 * HORA;
/** P1 e P2 são urgência alta (RF-A03). */
export const urgenciaAlta = (p: Prioridade) => p === 'P1' || p === 'P2';
/** 0 é o mais grave. */
export const peso = (p: Prioridade) => PRIORIDADES.indexOf(p);
export const aberto = (a: Alerta) => a.estado !== 'resolvido';
