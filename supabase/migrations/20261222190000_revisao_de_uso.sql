-- "Escalar agora" e "Reabrir" avisam mesmo em manutenção ou silêncio geral.
alter table oncall.alertas add column fura_silencio boolean not null default false;
grant update (fura_silencio) on oncall.alertas to oncall_pessoa;
