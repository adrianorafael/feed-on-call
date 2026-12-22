# 0001. Um domínio puro serve ao navegador e ao servidor

Data: 2026-12-22. Estado: aceita.

**Contexto.** A demonstração precisa rodar sem banco e se comportar como o produto. Duas implementações divergem na primeira correção.

**Decisão.** Toda regra vive em `lib/dominio`, em funções puras que recebem o estado, o comando e a hora, e devolvem o estado novo. No navegador, o provedor guarda o estado em memória. No servidor, `lib/dados` carrega o estado do Postgres, aplica a mesma função e grava a diferença numa transação.

**Consequências.** Uma trava por instalação (`pg_advisory_xact_lock`) põe os comandos em fila, o que basta para uma empresa por instalação. Se a carga de sinais passar disso, a entrada ganha fila própria antes.

**Alternativa descartada.** Regras em SQL: mais rápidas, mas impossíveis de rodar na demonstração.
