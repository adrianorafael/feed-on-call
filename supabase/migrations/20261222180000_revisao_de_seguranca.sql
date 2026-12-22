-- Achados da revisão de segurança da versão 0.1.0.

-- A assinatura da AWS prova que a mensagem é da AWS, não de qual conta. O
-- primeiro tópico confirmado vira o único aceito.
alter table oncall.segredos_da_origem add column topico text;
grant update (topico) on oncall.segredos_da_origem to oncall_motor;

-- Trocar o endereço mantém o segredo da assinatura, que é da ferramenta, e
-- solta o tópico: quem administra vai confirmar de novo.
create or replace function oncall.gravar_credenciais_da_origem(origem text, identificador text, token text, assinatura text, fim text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform oncall.exigir_administrador();
  insert into oncall.segredos_da_origem as s (origem_id, identificador_hash, token_hash, assinatura_cifrada) values (origem, identificador, token, assinatura)
  on conflict (origem_id) do update set identificador_hash = excluded.identificador_hash, token_hash = excluded.token_hash,
    assinatura_cifrada = coalesce(excluded.assinatura_cifrada, s.assinatura_cifrada), topico = null, gravado_em = now();
  update oncall.origens set final = fim, tem_assinatura = (select assinatura_cifrada is not null from oncall.segredos_da_origem where origem_id = origem) where id = origem;
end $$;

-- O token do FeedSM não segue para outro servidor: mudou o host, cola de novo.
create function oncall.soltar_credencial_do_feedsm() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if substring(lower(new.feedsm_url) from '^https://([^/?#]*)') is distinct from substring(lower(old.feedsm_url) from '^https://([^/?#]*)') then
    delete from oncall.segredo_do_feedsm;
    new.feedsm_tem_credencial := false;
  end if;
  return new;
end $$;
-- O domínio também apaga a marca, e a gravação é coluna a coluna.
grant update (feedsm_tem_credencial) on oncall.config to oncall_pessoa;
revoke execute on function oncall.soltar_credencial_do_feedsm() from public;
create trigger soltar_credencial_do_feedsm before update of feedsm_url on oncall.config for each row execute function oncall.soltar_credencial_do_feedsm();

-- O mesmo contato pode ser chamado de novo minutos depois: a chave do aviso
-- leva a hora da regra pessoal, como em `<contato>+5.<tentativa>`.
alter table oncall.avisos drop constraint avisos_id_e_a_chave;
alter table oncall.avisos add constraint avisos_id_e_a_chave check (
  concat_ws('.', alerta_id, ciclo, ordinal, coalesce(pessoa_id, canal_id), coalesce(contato_id, 'canal'), tentativa) in (id, regexp_replace(id, '\+\d+(\.\d+)$', '\1')));
