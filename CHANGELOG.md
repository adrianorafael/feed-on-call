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
