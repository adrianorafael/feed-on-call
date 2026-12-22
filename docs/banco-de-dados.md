# Banco de dados

Postgres do Supabase, esquema `oncall`. O servidor carrega o estado, aplica o domínio e grava a diferença ([ADR 0001](decisoes/0001-dominio-unico-e-dois-modos.md)). O código fica em `lib/dados`, e o contrato em `lib/dados/contrato.ts`.

## Papéis

| Papel | Para quê |
|---|---|
| `oncall_app` | Entra no banco (`FEEDONCALL_BANCO_URL`). Sozinho não lê nada: só assume os dois abaixo. |
| `oncall_pessoa` | Usado em nome de alguém. A RLS lê o usuário em `request.jwt.claims`. |
| `oncall_motor` | Recebe sinais, roda o tique, autentica origens e confere quem entra. |

`anon`, `authenticated` e `service_role` não têm acesso ao esquema. Com o próprio token, ninguém lê nem grava pela API do Supabase, mesmo que o esquema seja exposto por engano. Por isso o servidor assume `oncall_pessoa`, e não `authenticated`: assim dá para liberar a escrita ao servidor sem liberar à API.

## Como uma gravação acontece

1. `begin`, tempo máximo de 15 s por comando e de 10 s pela trava.
2. `pg_advisory_xact_lock`: uma gravação por vez na instalação inteira.
3. `set local role` e, para pessoa, a conferência de que a conta ligada é a do pedido.
4. Leitura, domínio e gravação só das colunas que mudaram.

Se a RLS esconder uma linha que deveria mudar, a gravação falha com `AcessoNegado` e tudo é desfeito. Regra repetida no banco vira `Conflito`, com frase pronta para a tela.

`transacionar` lê todos os alertas, mas só traz eventos e avisos do que está aberto ou mudou nas últimas 24 horas. `carregar` traz tudo.

O tique e os sinais precisam do ator `motor`. Uma pessoa só cria aviso de chamado, então rodar `tique` na transação dela falha.

## Tabelas

Uma por entidade de `lib/dominio/tipos.ts`, com o mesmo nome: `pessoas`, `politicas`, `equipes`, `escalas`, `substituicoes`, `servicos`, `regras`, `origens`, `canais`, `salas`, `alertas`, `eventos`, `avisos`, `envios`. `config` e `pulso` têm uma linha só. `seq` guarda a ordem de chegada.

| Tabela | Observação |
|---|---|
| `contatos` | Separada de `pessoas` porque o valor é dado pessoal. Cada um lê os seus, quem administra lê todos, e os outros recebem a máscara por `contatos_mascarados()`. |
| `segredos_da_origem` | Hash do endereço e do token, e o segredo de assinatura cifrado. |
| `segredos_do_canal`, `segredo_do_feedsm` | Cifrados com AES-256-GCM. A chave fica fora do banco. |
| `limites`, `chaves_usadas` | Limite de chamadas e idempotência. A chave é guardada em hash. |

Só o motor lê segredo. Quem administra grava por função e não consegue ler de volta.

O alerta guarda os ids de origem, serviço, equipe, política e regra sem chave estrangeira: ele é histórico e continua valendo depois que o cadastro sai.

## O que o banco garante sozinho

- Um alerta aberto por origem e chave.
- O id do aviso é a `chaveDoAviso` do domínio, conferida por restrição. O mesmo aviso não entra duas vezes.
- Número `ALR` único e em sequência, consumido só pelos alertas criados.
- Evento não muda. Some só com o alerta, na retenção.
- Sempre existe um administrador ativo.
- Trocar o e-mail de uma pessoa desliga a conta antiga na mesma hora.

## Quem grava o quê

As políticas repetem `impedimento` (`lib/dominio/comandos.ts`). Mudou uma, muda a outra: `qa/banco/papeis.test.ts` roda cada comando com seis pessoas e compara as respostas.

| Dado | Quem |
|---|---|
| Alertas, salas, anotações, chamados | Administrador e responsável |
| Escalas e trocas de plantão | Administrador e gestor da equipe. Quem é da equipe assume ou pega o plantão para si. |
| Equipe | Administrador e gestor |
| Perfil e contatos | A própria pessoa e o administrador |
| Políticas, serviços, regras, origens, canais, configurações, pessoas | Administrador |

## Retenção

`podar`, do domínio, tira o alerta resolvido depois de `retencaoDias`, e o banco leva junto eventos, avisos e envios. Quem roda é o tique. Linhas vencidas de `limites` e `chaves_usadas` saem aos poucos, a cada chamada; chave de idempotência dura 7 dias. Salas de crise não têm prazo.

## Instalar

1. Aplique `supabase/migrations`, em ordem, como `postgres`.
2. Dê senha ao papel de entrada: `alter role oncall_app password '...'`. Sem senha ele não entra.
3. Monte `FEEDONCALL_BANCO_URL` com `oncall_app`. No pooler do Supabase o usuário é `oncall_app.<ref do projeto>`.
4. Crie o primeiro administrador: `node scripts/primeiro-administrador.mjs "Nome" email`.

Fora de `localhost` a conexão usa TLS. Para conferir também o certificado, use `sslmode=verify-full` na URL e aponte `NODE_EXTRA_CA_CERTS` para o certificado do projeto.

## Testar

`npm run test:banco` sobe um Postgres temporário na porta 55432, aplica as migrações do zero, roda os casos em paralelo e derruba tudo, também quando falha. Pede Postgres 16 ou mais novo. `qa/banco/stubs.sql` imita o pouco do Supabase que as migrações usam.
