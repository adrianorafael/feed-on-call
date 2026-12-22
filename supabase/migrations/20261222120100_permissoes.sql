-- Feed on-call: papéis, funções e RLS.
--
-- oncall_app     entra no banco (FEEDONCALL_BANCO_URL) e sozinho não lê nada.
-- oncall_pessoa  o servidor assume em nome de alguém. RLS por request.jwt.claims.
-- oncall_motor   o servidor assume para receber sinais, avisar e autenticar.
--
-- anon e authenticated não têm acesso nenhum ao esquema: com o próprio token,
-- ninguém chega aqui pela API do Supabase.
-- As políticas repetem `impedimento` (lib/dominio/comandos.ts). Mudou lá, muda aqui.

do $$ begin
  if not exists (select from pg_roles where rolname = 'oncall_motor') then create role oncall_motor nologin; end if;
  if not exists (select from pg_roles where rolname = 'oncall_pessoa') then create role oncall_pessoa nologin; end if;
  -- Sem senha não entra: defina com ALTER ROLE na instalação.
  if not exists (select from pg_roles where rolname = 'oncall_app') then create role oncall_app login noinherit; end if;
end $$;
grant oncall_motor, oncall_pessoa to oncall_app;

revoke all on schema oncall from public;
grant usage on schema oncall to oncall_motor, oncall_pessoa;

-- Quem pede ----------------------------------------------------------------

create function oncall.eu() returns text language sql stable security definer set search_path = '' as $$
  select id from oncall.pessoas
   where ativa and usuario_id = (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
create function oncall.administra() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from oncall.pessoas where id = oncall.eu() and papel = 'administrador')
$$;
-- Quem responde a alertas: todos, menos quem só observa.
create function oncall.responde() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from oncall.pessoas where id = oncall.eu() and papel in ('administrador', 'responsavel'))
$$;
create function oncall.gere(equipe text) returns boolean language sql stable security definer set search_path = '' as $$
  select oncall.administra() or (oncall.responde() and exists (
    select from oncall.equipes where id = equipe and membros @> jsonb_build_array(jsonb_build_object('pessoaId', oncall.eu(), 'papel', 'gestor'))))
$$;
create function oncall.gere_escala(escala text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(oncall.gere((select equipe_id from oncall.escalas where id = escala)), false)
$$;
create function oncall.membro_da_escala(escala text) returns boolean language sql stable security definer set search_path = '' as $$
  select oncall.responde() and exists (
    select from oncall.escalas s join oncall.equipes q on q.id = s.equipe_id
     where s.id = escala and q.membros @> jsonb_build_array(jsonb_build_object('pessoaId', oncall.eu())))
$$;

-- Leitura ------------------------------------------------------------------

-- Contato de outra pessoa, para quem não administra. A máscara é a de `mascarar` (lib/dominio/motor.ts).
create function oncall.contatos_mascarados() returns table (pessoa_id text, id text, posicao integer, meio text, valor text, rotulo text)
language sql stable security definer set search_path = '' as $$
  select c.pessoa_id, c.id, c.posicao, c.meio,
    case when c.meio = 'email' then left(split_part(c.valor, '@', 1), 2) || '***@' || split_part(c.valor, '@', 2)
         when length(c.valor) > 4 then '*** ' || right(c.valor, 4) else '***' end,
    c.rotulo
  from oncall.contatos c
  where oncall.eu() is not null and not oncall.administra() and c.pessoa_id <> oncall.eu()
$$;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'oncall' loop
    execute format('alter table oncall.%I enable row level security', t);
    execute format('create policy motor on oncall.%I to oncall_motor using (true) with check (true)', t);
    execute format('grant select on oncall.%I to oncall_motor', t);
  end loop;
  foreach t in array array['pessoas', 'politicas', 'equipes', 'escalas', 'substituicoes', 'servicos', 'regras', 'origens', 'canais', 'salas', 'alertas', 'eventos', 'avisos', 'envios', 'config', 'pulso'] loop
    execute format('grant select on oncall.%I to oncall_pessoa', t);
    execute format('create policy ler on oncall.%I for select to oncall_pessoa using ((select oncall.eu()) is not null)', t);
  end loop;
end $$;
grant select on oncall.contatos to oncall_pessoa;
create policy ler on oncall.contatos for select to oncall_pessoa using (pessoa_id = (select oncall.eu()) or (select oncall.administra()));

-- O que o motor grava ------------------------------------------------------

grant insert, update, delete on oncall.alertas to oncall_motor;
grant insert on oncall.eventos to oncall_motor;
grant insert, update on oncall.avisos, oncall.envios to oncall_motor;
grant update on oncall.pulso to oncall_motor;
grant update (ultimo_sinal_em, recebidos) on oncall.origens to oncall_motor;
grant update (ultimo_teste) on oncall.canais to oncall_motor;
grant usage, select on sequence oncall.numero_do_alerta to oncall_motor, oncall_pessoa;

-- O que uma pessoa grava ---------------------------------------------------

-- Cadastros de administrador.
do $$ declare t text; begin
  foreach t in array array['politicas', 'servicos', 'regras', 'origens', 'canais'] loop
    execute format('grant insert, delete on oncall.%I to oncall_pessoa', t);
    execute format('create policy criar on oncall.%I for insert to oncall_pessoa with check ((select oncall.administra()))', t);
    execute format('create policy mudar on oncall.%I for update to oncall_pessoa using ((select oncall.administra())) with check (true)', t);
    execute format('create policy excluir on oncall.%I for delete to oncall_pessoa using ((select oncall.administra()))', t);
  end loop;
end $$;
grant update (nome, descricao, passos, repeticoes) on oncall.politicas to oncall_pessoa;
grant update (nome, descricao, equipe_id, politica_id, prioridade_padrao, correlacionar, manutencoes, servico_feedsm) on oncall.servicos to oncall_pessoa;
grant update (nome, ordem, ativa, juncao, condicoes, servico_id, equipe_id, politica_id, prioridade, silenciar, abrir_incidente) on oncall.regras to oncall_pessoa;
grant update (nome, ativa, servico_id, mapeamento, exige_token, sinal_de_vida_min) on oncall.origens to oncall_pessoa;
grant update (nome, meio, ativo, equipe_id, config, ultimo_teste) on oncall.canais to oncall_pessoa;
grant update (organizacao, fuso, politica_padrao_id, reabrir_em_min, correlacao_min, retencao_dias, silencio_ate, silencio_motivo, feedsm_ativo, feedsm_url, feedsm_prioridades, feedsm_resolver_junto) on oncall.config to oncall_pessoa;
create policy mudar on oncall.config for update to oncall_pessoa using ((select oncall.administra())) with check (true);

-- Pessoas: quem administra muda tudo; cada um muda o próprio perfil. O gatilho segura as outras colunas.
grant insert, update (nome, email, papel, fuso, ativa, regras_alta, regras_baixa, silencio) on oncall.pessoas to oncall_pessoa;
create policy criar on oncall.pessoas for insert to oncall_pessoa with check ((select oncall.administra()) and usuario_id is null);
create policy mudar on oncall.pessoas for update to oncall_pessoa using (id = (select oncall.eu()) or (select oncall.administra())) with check (true);
create function oncall.guardar_pessoa() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'oncall_pessoa' and (new.nome, new.email, new.papel, new.ativa) is distinct from (old.nome, old.email, old.papel, old.ativa) and not oncall.administra() then
    raise exception 'Só um administrador muda isto.' using errcode = '42501';
  end if;
  -- E-mail novo, vínculo novo: quem tinha a conta antiga não entra mais por ela.
  if lower(new.email) <> lower(old.email) then new.usuario_id := null; end if;
  return new;
end $$;
create trigger guardar_pessoa before update on oncall.pessoas for each row execute function oncall.guardar_pessoa();
create function oncall.guardar_administrador() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from oncall.pessoas where ativa and papel = 'administrador') then
    raise exception 'A instalação precisa de um administrador ativo.' using errcode = '23514';
  end if;
  return null;
end $$;
create trigger guardar_administrador after update on oncall.pessoas for each row
  when (old.papel = 'administrador' and old.ativa and (new.papel <> 'administrador' or not new.ativa)) execute function oncall.guardar_administrador();

grant insert, delete, update (posicao, meio, valor, rotulo) on oncall.contatos to oncall_pessoa;
create policy criar on oncall.contatos for insert to oncall_pessoa with check (pessoa_id = (select oncall.eu()) or (select oncall.administra()));
create policy mudar on oncall.contatos for update to oncall_pessoa using (pessoa_id = (select oncall.eu()) or (select oncall.administra()));
create policy excluir on oncall.contatos for delete to oncall_pessoa using (pessoa_id = (select oncall.eu()) or (select oncall.administra()));

-- Equipes e escalas: também o gestor.
grant insert, delete, update (nome, descricao, politica_id, membros, grupo_feedsm) on oncall.equipes to oncall_pessoa;
create policy criar on oncall.equipes for insert to oncall_pessoa with check ((select oncall.administra()));
create policy mudar on oncall.equipes for update to oncall_pessoa using (oncall.gere(id)) with check (true);
create policy excluir on oncall.equipes for delete to oncall_pessoa using ((select oncall.administra()));
grant insert, delete, update (nome, equipe_id, fuso, camadas) on oncall.escalas to oncall_pessoa;
create policy criar on oncall.escalas for insert to oncall_pessoa with check (oncall.gere(equipe_id));
create policy mudar on oncall.escalas for update to oncall_pessoa using (oncall.gere(equipe_id)) with check (oncall.gere(equipe_id));
create policy excluir on oncall.escalas for delete to oncall_pessoa using (oncall.gere(equipe_id));
grant insert, delete on oncall.substituicoes to oncall_pessoa;
create policy criar on oncall.substituicoes for insert to oncall_pessoa with check (
  criada_por_id = (select oncall.eu()) and (oncall.gere_escala(escala_id) or (pessoa_id = (select oncall.eu()) and oncall.membro_da_escala(escala_id))));
create policy excluir on oncall.substituicoes for delete to oncall_pessoa using (
  (select oncall.responde()) and ((select oncall.eu()) in (pessoa_id, criada_por_id) or oncall.gere_escala(escala_id)));

-- Alertas: abrir à mão e responder. O que veio da ferramenta não muda.
grant insert, update (estado, prioridade, responsavel_id, principal_id, sala_id, ciclo, ciclo_inicio_em, pausado_desde, silenciado, adiado_ate, atualizado_em, assumido_em, resolvido_em, enviado_ao_feedsm) on oncall.alertas to oncall_pessoa;
create policy criar on oncall.alertas for insert to oncall_pessoa with check ((select oncall.responde()) and conector = 'manual' and origem_id is null and incidente is null);
create policy mudar on oncall.alertas for update to oncall_pessoa using ((select oncall.responde())) with check (true);
-- A linha do tempo só cresce, e cada um assina o que fez.
grant insert on oncall.eventos to oncall_pessoa;
create policy criar on oncall.eventos for insert to oncall_pessoa with check ((select oncall.responde()) and (autor_id = (select oncall.eu()) or (autor_id is null and tipo = 'feedsm')));
-- Avisos: chamar uma pessoa (ordinal a partir de 1000) e cancelar o que está na fila.
grant insert, update (situacao) on oncall.avisos to oncall_pessoa;
create policy criar on oncall.avisos for insert to oncall_pessoa with check (
  (select oncall.responde()) and ordinal >= 1000 and tentativa = 1 and situacao = 'pendente' and pessoa_id is not null);
create policy mudar on oncall.avisos for update to oncall_pessoa using ((select oncall.responde()) and situacao = 'pendente') with check (situacao = 'cancelado');
grant insert on oncall.envios to oncall_pessoa;
create policy criar on oncall.envios for insert to oncall_pessoa with check ((select oncall.responde()) and situacao = 'pendente' and tentativas = 0);
grant insert, update (titulo, estado, link, comandante_id, encerrada_em, notas, resumo, causa, acoes) on oncall.salas to oncall_pessoa;
create policy criar on oncall.salas for insert to oncall_pessoa with check ((select oncall.responde()) and criada_por_id = (select oncall.eu()));
create policy mudar on oncall.salas for update to oncall_pessoa using ((select oncall.responde())) with check (true);

-- Operações que precisam de mais do que o papel tem ------------------------

-- Quem administra grava segredo sem poder ler. O motor lê.
create function oncall.exigir_administrador() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if current_setting('role', true) is distinct from 'oncall_motor' and not oncall.administra() then
    raise exception 'Só um administrador muda isto.' using errcode = '42501';
  end if;
end $$;
create function oncall.gravar_credenciais_da_origem(origem text, identificador text, token text, assinatura text, fim text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform oncall.exigir_administrador();
  insert into oncall.segredos_da_origem (origem_id, identificador_hash, token_hash, assinatura_cifrada) values (origem, identificador, token, assinatura)
  on conflict (origem_id) do update set identificador_hash = excluded.identificador_hash, token_hash = excluded.token_hash, assinatura_cifrada = excluded.assinatura_cifrada, gravado_em = now();
  update oncall.origens set final = fim, tem_assinatura = assinatura is not null where id = origem;
end $$;
-- A ferramenta só mostra o segredo depois de receber o endereço: por isso ele é gravado à parte.
create function oncall.gravar_assinatura_da_origem(origem text, assinatura text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform oncall.exigir_administrador();
  update oncall.segredos_da_origem set assinatura_cifrada = assinatura, gravado_em = now() where origem_id = origem;
  if not found then raise exception 'Gere o endereço da origem antes.' using errcode = 'P0002'; end if;
  update oncall.origens set tem_assinatura = true where id = origem;
end $$;
create function oncall.gravar_segredo_do_canal(canal text, valor text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform oncall.exigir_administrador();
  insert into oncall.segredos_do_canal (canal_id, cifrado) values (canal, valor)
  on conflict (canal_id) do update set cifrado = excluded.cifrado, gravado_em = now();
  update oncall.canais set tem_segredo = true where id = canal;
end $$;
create function oncall.gravar_credencial_do_feedsm(valor text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform oncall.exigir_administrador();
  insert into oncall.segredo_do_feedsm (cifrado) values (valor) on conflict (id) do update set cifrado = excluded.cifrado, gravado_em = now();
  update oncall.config set feedsm_tem_credencial = true where id = 1;
end $$;

-- Liga a conta do Supabase à pessoa ativa de mesmo e-mail. Só com e-mail confirmado.
create function oncall.vincular_pessoa(usuario uuid) returns text language plpgsql security definer set search_path = '' as $$
declare endereco text; achada text; ligada uuid;
begin
  select lower(email) into endereco from auth.users where id = usuario and email_confirmed_at is not null;
  select id, usuario_id into achada, ligada from oncall.pessoas where lower(email) = endereco and ativa;
  if achada is not null and ligada = usuario then return achada; end if;
  update oncall.pessoas set usuario_id = null where usuario_id = usuario;
  update oncall.pessoas set usuario_id = usuario where id = achada;
  return achada;
end $$;

create function oncall.criar_primeiro_administrador(novo_nome text, novo_email text) returns text language plpgsql security definer set search_path = '' as $$
declare novo text := gen_random_uuid()::text;
begin
  perform pg_advisory_xact_lock(7302614);
  if exists (select from oncall.pessoas where ativa and papel = 'administrador') then
    raise exception 'Já existe um administrador ativo.' using errcode = '23505';
  end if;
  insert into oncall.pessoas (id, nome, email, papel, fuso, ativa, silencio)
  values (novo, trim(novo_nome), lower(trim(novo_email)), 'administrador', (select fuso from oncall.config), true, '{"ativo": false, "de": "22:00", "ate": "07:00", "modo": "segurar"}');
  return novo;
end $$;

-- Janela fixa. Cada chamada também apaga até 50 linhas vencidas.
create function oncall.contar_no_limite(qual text, maximo integer, janela_seg integer) returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer; j bigint := floor(extract(epoch from clock_timestamp()) / janela_seg);
begin
  delete from oncall.limites where ctid = any (array(select ctid from oncall.limites where expira_em < now() limit 50 for update skip locked));
  insert into oncall.limites as l (chave, janela, expira_em) values (qual, j, to_timestamp((j + 1) * janela_seg))
  on conflict (chave, janela) do update set total = l.total + 1 returning total into n;
  return n <= maximo;
end $$;
create function oncall.usar_chave(qual text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from oncall.chaves_usadas where ctid = any (array(select ctid from oncall.chaves_usadas where expira_em < now() limit 50 for update skip locked));
  insert into oncall.chaves_usadas (chave, expira_em) values (qual, now() + interval '7 days') on conflict do nothing;
  return found;
end $$;

revoke all on all functions in schema oncall from public;
grant execute on function oncall.eu(), oncall.administra(), oncall.responde(), oncall.gere(text), oncall.gere_escala(text), oncall.membro_da_escala(text), oncall.contatos_mascarados(),
  oncall.guardar_pessoa(), oncall.guardar_administrador() to oncall_pessoa;
grant execute on function oncall.gravar_credenciais_da_origem(text, text, text, text, text), oncall.gravar_assinatura_da_origem(text, text), oncall.gravar_segredo_do_canal(text, text), oncall.gravar_credencial_do_feedsm(text) to oncall_pessoa, oncall_motor;
grant execute on function oncall.vincular_pessoa(uuid), oncall.criar_primeiro_administrador(text, text), oncall.contar_no_limite(text, integer, integer), oncall.usar_chave(text) to oncall_motor;
