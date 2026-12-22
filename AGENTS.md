# Instruções para agentes

Feed on-call: plantão e escalonamento de alertas, compatível com o FeedSM. Leia a [especificação](specs/0001-feed-on-call.md) e a [arquitetura](docs/arquitetura.md) antes de mudar regra.

Next.js 16.5: a documentação certa é a do pacote, em `node_modules/next/dist/docs/`. Não confie na memória.

## Regras

- Regra de plantão mora só em `lib/dominio`, em função pura. Demonstração e instalação usam a mesma. Nunca copie regra para a tela, a rota ou o SQL.
- `process.env` só em `lib/env.ts`.
- Comando novo entra em `EsquemaComando`, `impedimento` e `aplicar`, com teste. Se grava campo novo, entra também no `MAPA` de `lib/dados/estado.ts` e numa migração.
- Conector novo é uma entrada em `CATALOGO`, com exemplo de disparo e de resolução. O teste roda os dois. Diga em `conferencia` o que foi e o que não foi conferido.
- `app/feedsm.css` é cópia do FeedSM. Não edite.
- Nada de `style` inline: a CSP bloqueia. Use classe ou atributo de SVG.
- Texto em português do Brasil, curto, sem travessão.
- Contato de pessoa e segredo nunca vão para registro, erro ou tela de outra pessoa.
- Migração já publicada não se edita. Crie outra.
- Commit sem atribuição de IA. O hook confere.

## Antes de entregar

`npm run lint`, `npm run typecheck`, `npm test`, `npm run test:banco`, `npm run build`, `npm run test:telas` e `npm run scan`.

## Armadilhas já encontradas

- O zod sonda `eval`. `jitless` em `lib/dominio/comandos.ts` evita a violação de CSP.
- `tique` e `receber` só gravam com o ator `motor`. Dentro da transação de uma pessoa, a RLS recusa.
- O FeedSM responde ao webhook sem o número do INC. O número chega depois, pelo webhook de volta.
- O SNS manda o corpo como `text/plain`.
