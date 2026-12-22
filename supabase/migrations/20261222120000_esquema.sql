-- Feed on-call: tabelas. Uma por entidade de lib/dominio/tipos.ts.
-- O esquema `oncall` não entra na API de dados do Supabase. Quem lê e grava é
-- o servidor, pelos papéis da migração seguinte. Mapa em docs/banco-de-dados.md.
--
-- O que não tem vida própria (camadas, passos, condições, notas) fica em jsonb:
-- o domínio sempre lê e grava a entidade inteira. `seq` guarda a ordem de chegada.

create schema oncall;

create table oncall.pessoas (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  -- Só `vincular_pessoa` escreve aqui.
  usuario_id uuid unique references auth.users (id) on delete set null,
  nome text not null,
  email text not null,
  papel text not null check (papel in ('administrador', 'responsavel', 'observador')),
  fuso text not null,
  ativa boolean not null,
  regras_alta jsonb not null default '[]',
  regras_baixa jsonb not null default '[]',
  silencio jsonb not null
);
create unique index pessoas_email on oncall.pessoas (lower(email));

-- Tabela à parte porque o valor é dado pessoal: só a pessoa, quem administra e o motor leem.
create table oncall.contatos (
  pessoa_id text not null references oncall.pessoas (id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  posicao integer not null,
  meio text not null check (meio in ('voz', 'sms', 'whatsapp', 'telegram', 'email', 'push')),
  valor text not null,
  rotulo text not null default '',
  -- O id vem do navegador: dentro da pessoa, para ninguém esbarrar no contato de outra.
  primary key (pessoa_id, id)
);

create table oncall.politicas (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  nome text not null,
  descricao text not null default '',
  passos jsonb not null,
  repeticoes integer not null check (repeticoes between 0 and 5)
);

create table oncall.equipes (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  nome text not null,
  descricao text not null default '',
  politica_id text references oncall.politicas (id),
  membros jsonb not null default '[]',
  grupo_feedsm text not null default ''
);

create table oncall.escalas (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  nome text not null,
  equipe_id text not null references oncall.equipes (id),
  fuso text not null,
  camadas jsonb not null
);
create index escalas_equipe on oncall.escalas (equipe_id);

create table oncall.substituicoes (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  escala_id text not null references oncall.escalas (id) on delete cascade,
  pessoa_id text not null references oncall.pessoas (id),
  de timestamptz not null,
  ate timestamptz not null,
  motivo text not null default '',
  criada_por_id text not null references oncall.pessoas (id),
  criada_em timestamptz not null,
  check (de < ate)
);
create index substituicoes_escala on oncall.substituicoes (escala_id, ate);

create table oncall.servicos (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  nome text not null,
  descricao text not null default '',
  equipe_id text not null references oncall.equipes (id),
  politica_id text references oncall.politicas (id),
  prioridade_padrao text not null check (prioridade_padrao in ('P1', 'P2', 'P3', 'P4')),
  correlacionar boolean not null,
  manutencoes jsonb not null default '[]',
  servico_feedsm text not null default ''
);
create index servicos_equipe on oncall.servicos (equipe_id);

create table oncall.regras (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  nome text not null,
  ordem integer not null,
  ativa boolean not null,
  juncao text not null check (juncao in ('todas', 'qualquer')),
  condicoes jsonb not null,
  servico_id text references oncall.servicos (id),
  equipe_id text references oncall.equipes (id),
  politica_id text references oncall.politicas (id),
  prioridade text check (prioridade in ('P1', 'P2', 'P3', 'P4')),
  silenciar boolean not null,
  abrir_incidente boolean not null
);

create table oncall.origens (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  nome text not null,
  conector text not null,
  ativa boolean not null,
  servico_id text references oncall.servicos (id),
  mapeamento jsonb,
  exige_token boolean not null,
  tem_assinatura boolean not null default false,
  final text not null default '',
  sinal_de_vida_min integer,
  ultimo_sinal_em timestamptz,
  recebidos integer not null default 0,
  criada_em timestamptz not null
);

create table oncall.canais (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  nome text not null,
  meio text not null check (meio in ('voz', 'sms', 'whatsapp', 'telegram', 'email', 'push', 'slack', 'teams', 'webhook')),
  ativo boolean not null,
  equipe_id text references oncall.equipes (id) on delete set null,
  config jsonb not null default '{}',
  tem_segredo boolean not null default false,
  ultimo_teste jsonb
);

create table oncall.salas (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  titulo text not null,
  estado text not null check (estado in ('aberta', 'encerrada')),
  link text not null default '',
  comandante_id text references oncall.pessoas (id),
  criada_em timestamptz not null,
  criada_por_id text not null references oncall.pessoas (id),
  encerrada_em timestamptz,
  notas jsonb not null default '[]',
  resumo text not null default '',
  causa text not null default '',
  acoes jsonb not null default '[]'
);

-- origem_id, servico_id, equipe_id, politica_id e regra_id não têm chave
-- estrangeira de propósito: o alerta é histórico e sobrevive ao cadastro.
create table oncall.alertas (
  id text primary key check (length(id) between 1 and 64),
  seq bigint generated always as identity,
  numero text not null unique check (numero ~ '^ALR[0-9]{7,}$'),
  titulo text not null,
  descricao text not null default '',
  estado text not null check (estado in ('disparado', 'em_atendimento', 'adiado', 'resolvido')),
  prioridade text not null check (prioridade in ('P1', 'P2', 'P3', 'P4')),
  severidade text not null check (severidade in ('critica', 'alta', 'media', 'baixa', 'informativa')),
  origem_id text,
  conector text not null,
  chave text not null,
  link text not null default '',
  recurso text not null default '',
  servico_origem text not null default '',
  ambiente text not null default '',
  etiquetas jsonb not null default '{}',
  servico_id text,
  equipe_id text,
  politica_id text,
  regra_id text,
  responsavel_id text references oncall.pessoas (id),
  principal_id text references oncall.alertas (id) on delete set null deferrable initially deferred,
  sala_id text references oncall.salas (id) on delete set null,
  ciclo integer not null check (ciclo >= 1),
  ciclo_inicio_em timestamptz not null,
  pausado_desde timestamptz,
  silenciado text check (silenciado in ('regra', 'manutencao', 'geral')),
  adiado_ate timestamptz,
  ocorrencias integer not null,
  ultima_ocorrencia_em timestamptz not null,
  criado_em timestamptz not null,
  atualizado_em timestamptz not null,
  assumido_em timestamptz,
  resolvido_em timestamptz,
  incidente jsonb,
  enviado_ao_feedsm boolean not null default false
);
-- Um problema, um alerta aberto (RF-E06).
create unique index alertas_aberto_por_chave on oncall.alertas (coalesce(origem_id, ''), chave) where estado <> 'resolvido';
create index alertas_abertos on oncall.alertas (estado) where estado <> 'resolvido';
create index alertas_atualizado on oncall.alertas (atualizado_em);
create index alertas_principal on oncall.alertas (principal_id) where principal_id is not null;

create table oncall.eventos (
  id text primary key,
  seq bigint generated always as identity,
  alerta_id text not null references oncall.alertas (id) on delete cascade,
  tipo text not null,
  em timestamptz not null,
  autor_id text references oncall.pessoas (id),
  texto text not null
);
create index eventos_alerta on oncall.eventos (alerta_id);

-- `id` é a chaveDoAviso do domínio (alerta, ciclo, passo, pessoa ou canal,
-- contato e tentativa): a chave primária impede o mesmo aviso duas vezes.
create table oncall.avisos (
  id text primary key,
  seq bigint generated always as identity,
  alerta_id text not null references oncall.alertas (id) on delete cascade,
  ciclo integer not null,
  ordinal integer not null,
  pessoa_id text,
  canal_id text,
  contato_id text,
  meio text not null,
  destino text not null,
  tentativa integer not null check (tentativa between 1 and 10),
  situacao text not null check (situacao in ('pendente', 'enviando', 'enviado', 'falhou', 'cancelado')),
  criado_em timestamptz not null,
  enviar_apos timestamptz not null,
  enviado_em timestamptz,
  erro text not null default '',
  check ((pessoa_id is null) <> (canal_id is null)),
  constraint avisos_id_e_a_chave check (id = concat_ws('.', alerta_id, ciclo, ordinal, coalesce(pessoa_id, canal_id), coalesce(contato_id, 'canal'), tentativa))
);
create index avisos_alerta on oncall.avisos (alerta_id);
create index avisos_a_enviar on oncall.avisos (enviar_apos) where situacao in ('pendente', 'enviando');
create index avisos_recentes on oncall.avisos (criado_em);

create table oncall.envios (
  id text primary key,
  seq bigint generated always as identity,
  alerta_id text not null references oncall.alertas (id) on delete cascade,
  status text not null check (status in ('disparado', 'resolvido')),
  tentativas integer not null default 0,
  proxima_em timestamptz not null,
  situacao text not null check (situacao in ('pendente', 'enviado', 'falhou')),
  erro text not null default '',
  criado_em timestamptz not null
);
create index envios_alerta on oncall.envios (alerta_id);
create index envios_pendentes on oncall.envios (proxima_em) where situacao = 'pendente';

create table oncall.config (
  id integer primary key default 1 check (id = 1),
  organizacao text not null default 'Minha empresa',
  fuso text not null default 'America/Sao_Paulo',
  politica_padrao_id text references oncall.politicas (id),
  reabrir_em_min integer not null default 15,
  correlacao_min integer not null default 10,
  retencao_dias integer not null default 180 check (retencao_dias between 7 and 730),
  silencio_ate timestamptz,
  silencio_motivo text not null default '',
  feedsm_ativo boolean not null default false,
  feedsm_url text not null default '',
  feedsm_prioridades jsonb not null default '["P1"]',
  feedsm_tem_credencial boolean not null default false,
  feedsm_resolver_junto boolean not null default false
);
insert into oncall.config default values;

create table oncall.pulso (
  id integer primary key default 1 check (id = 1),
  ultimo_em timestamptz,
  avisos integer not null default 0,
  falhas integer not null default 0
);
insert into oncall.pulso default values;

-- Segredos. Hash onde só é preciso conferir; cifrado (AES-256-GCM, chave fora
-- do banco) onde é preciso usar.
create table oncall.segredos_da_origem (
  origem_id text primary key references oncall.origens (id) on delete cascade,
  identificador_hash text not null unique check (identificador_hash ~ '^[0-9a-f]{64}$'),
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  assinatura_cifrada text,
  gravado_em timestamptz not null default now()
);
create table oncall.segredos_do_canal (
  canal_id text primary key references oncall.canais (id) on delete cascade,
  cifrado text not null,
  gravado_em timestamptz not null default now()
);
create table oncall.segredo_do_feedsm (
  id integer primary key default 1 check (id = 1),
  cifrado text not null,
  gravado_em timestamptz not null default now()
);

-- Limite de chamadas e idempotência. A chave chega em hash e a linha expira.
create table oncall.limites (
  chave text not null,
  janela bigint not null,
  total integer not null default 1,
  expira_em timestamptz not null,
  primary key (chave, janela)
);
create index limites_expira on oncall.limites (expira_em);
create table oncall.chaves_usadas (
  chave text primary key,
  expira_em timestamptz not null
);
create index chaves_usadas_expira on oncall.chaves_usadas (expira_em);

-- Número ALR. O servidor lê o próximo sob a trava e consome só os que usou.
create sequence oncall.numero_do_alerta;
