# Changelog

Formato do Keep a Changelog, versões pelo SemVer.

## [Não publicado]

## [0.1.0] - 2026-12-22

### Adicionado

- Entrada de alertas das principais ferramentas de observabilidade, incluindo SAP Cloud ALM, com conector genérico para as demais.
- Regras de roteamento, correlação por serviço, manutenção e sinal de vida.
- Escalas com camadas, restrições e substituições. Políticas de escalonamento com repetição.
- Avisos por ligação, SMS, WhatsApp, Telegram, e-mail, push, Slack, Teams e webhook.
- Salas de crise com registro pós-incidente. Relatórios de resposta e de carga.
- Incidentes no FeedSM, de ida e de volta.
- Modo de demonstração, sem banco e sem credencial.

### Corrigido antes de publicar

- Motor parado não faz mais ninguém perder passo: o relógio dos alertas para junto.
- Reabrir um relacionado, escalar durante silêncio e subir a prioridade agora avisam.
- Pessoa desativada não aparece mais como cobertura, e a linha do tempo diz quando a pessoa não tem contato.
- Pedido de ajuda que falha é repetido mesmo com alguém no alerta.
- Turno de 24 horas e noite da hora repetida trocam certo no horário de verão.

### Segurança

- Regra pessoal repetida, emoji no contato ou caractere inválido num alerta não param mais o motor.
- Um contato não cala mais o aviso de um colega.
- CloudWatch só aceita o primeiro tópico confirmado e recusa mensagem velha. Sentry sem segredo é recusado. Incidente do FeedSM que só cita um alerta não o fecha.
- Limites de entrada e de login por par, expressão regular com teto de repetições e intervalo entre chamados à mesma pessoa.
- Mudar o servidor do FeedSM apaga o token guardado.
- `/api/saude` responde 503 quando o motor para.

### Dependências

- `@supabase/ssr` 0.12.7: sessão em cookie.
- `@supabase/supabase-js` 2.120.0: login por código.
- `lucide-react` 1.89.0: ícones, os mesmos do FeedSM.
- `next` 16.5.0: app.
- `postgres` 3.4.10: acesso ao banco com transação e papel.
- `react` 19.3.1: interface.
- `react-dom` 19.3.1: interface.
- `server-only` 0.0.1: barra código de servidor no navegador.
- `zod` 4.6.7: validação de entrada.
- `@tailwindcss/postcss` 4.3.5: estilos.
- `@types/node` 22.20.7: tipos.
- `@types/react` 19.3.3: tipos.
- `@types/react-dom` 19.3.0: tipos.
- `eslint` 9.39.5: lint.
- `eslint-config-next` 16.5.0: lint.
- `tailwindcss` 4.3.5: estilos, como no FeedSM.
- `typescript` 6.0.3: tipos.
- `vitest` 5.1.2: testes.
