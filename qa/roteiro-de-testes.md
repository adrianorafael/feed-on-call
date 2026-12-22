# Roteiro de testes, versão 0.1.0

## Automático

| Aceite da especificação | Onde |
|---|---|
| 1. Exemplo de cada conector dispara e resolve | `testes/unidade/dominio.test.ts`, `servidor.test.ts` |
| 2. Três passos na hora certa, assumir para tudo | `testes/unidade/dominio.test.ts` |
| 3. Motor duas vezes não repete aviso | `testes/unidade/dominio.test.ts`, `qa/banco/` |
| 4. Contato alheio não é lido | `qa/banco/rls.test.ts` |
| 5. Token errado, corpo grande e assinatura velha recusados | `testes/unidade/servidor.test.ts` |
| 6. Sem rolagem horizontal e sem violação de CSP | `testes/telas/percurso.mjs` |
| Instalação inteira: login, três papéis, cadastros, alerta, motor, link do aviso e saída | `qa/instalacao/percurso.mjs` |

## À mão, numa instalação de homologação

Estes casos dependem de conta real em outro serviço. Nenhum foi executado ainda.

| Caso | Passos | Esperado |
|---|---|---|
| CT-01 Login | Peça o código com e-mail cadastrado e com outro qualquer | A mesma tela nos dois. Só o primeiro recebe código |
| CT-02 Ligação | Canal Twilio, alerta P1 | O telefone toca e o link abre a resposta |
| CT-03 SMS, WhatsApp, Telegram, e-mail, push | Testar em cada canal | A mensagem chega. O WhatsApp exige modelo aprovado |
| CT-04 Slack e Teams | Testar em cada canal | A mensagem aparece no canal |
| CT-05 Ferramenta real | Ligue uma origem por ferramenta que você usa e force um alarme | Alerta abre e fecha sozinho |
| CT-06 SAP Cloud ALM | Siga o guia de integrações e gere um evento | Evento abre, fecha e mostra o número externo |
| CT-07 CloudWatch | Assine o tópico SNS | A assinatura é confirmada sozinha |
| CT-08 FeedSM | Alerta P1 com o FeedSM ligado | Incidente aberto e INC no alerta em até dois minutos |
| CT-09 Motor parado | Pause o agendamento por cinco minutos | A tela Agora avisa. Ao voltar, os avisos atrasados saem uma vez |
| CT-10 Papéis | Entre como responsável e como observador | Só aparecem as ações permitidas |
