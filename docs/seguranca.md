# Segurança

Nível N3: o sistema guarda telefone e horário de trabalho de pessoas e credenciais de outros sistemas.

## Onde cada segredo fica

| Segredo | Onde | Forma |
| --- | --- | --- |
| Endereço de entrada e token da origem | Banco | Só o SHA-256. Aparecem uma vez, ao gerar |
| Segredo de assinatura da origem | Banco | AES-256-GCM, amarrado à origem |
| Credencial de canal | Banco | AES-256-GCM, amarrada ao canal |
| Token do FeedSM | Banco | AES-256-GCM |
| Chave de cifra, segredo dos links e `CRON_SECRET` | Ambiente | Veja `.env.example` |

A AAD da cifra leva o id do dono. Copiar o texto cifrado de uma linha para outra não decifra. Nenhum segredo volta para a tela depois de salvo.

## Quem pode o quê

- Toda página do app e toda Server Action conferem a assinatura do token de sessão e se a pessoa continua ativa. O `proxy.ts` só renova a sessão e não é barreira.
- O domínio confere a permissão e o banco confere de novo pela RLS.
- Só administrador gera endereço, grava credencial e testa canal.

## Entrar

Código por e-mail, sem senha. A resposta é igual para e-mail conhecido e desconhecido, e o envio só acontece depois dela, para o tempo não denunciar quem existe. Limites em 15 minutos: 5 pedidos e 10 conferências para cada par de e-mail e IP, 30 por e-mail e 20 pedidos ou 30 conferências por IP. O limite curto é do par para um estranho não trancar a porta de alguém. Fora da Vercel, diga em `FEEDONCALL_CABECALHO_IP` que cabeçalho o seu proxy escreve. A volta depois de entrar só aceita caminho deste site.

O modelo de e-mail do Supabase precisa mostrar `{{ .Token }}`. O padrão manda só um link.

## Link do aviso

`/responder/<token>` vale 24 horas, para um alerta, um ciclo e uma pessoa. Abrir nunca muda nada, porque aplicativo de mensagem abre link sozinho. Só o botão assume ou resolve. Quem tem o link age como a pessoa, então ele não deve ser encaminhado. Desativar a pessoa ou reabrir o alerta invalida o link. A página não manda o endereço no `Referer`.

## Chamadas para fora

Toda saída passa por `lib/seguranca/saida.ts`:

- só HTTPS na porta 443, sem usuário na URL;
- o nome é resolvido uma vez, todos os endereços precisam ser públicos e a conexão usa o endereço conferido;
- redirecionamento não é seguido;
- 10 segundos por chamada e resposta de até 64 KB;
- Slack e Teams só aceitam os domínios deles.

O erro mostrado na tela traz o provedor e o código HTTP. O texto do provedor é descartado, porque pode repetir telefone ou token.

## Entrada

Endereço de 32 bytes aleatórios, 404 igual para tudo o que não existe, 1 MB por corpo e 300 chamadas aceitas por minuto por origem. Chamada sem credencial conta à parte, por IP, para quem só tem o endereço não calar a ferramenta. O certificado do SNS e a confirmação da inscrição só saem para `sns.<região>.amazonaws.com`.

## Registro

Uma linha JSON por fato, com códigos e identificadores internos. Corpo recebido, contato, endereço secreto e mensagem de erro de terceiro nunca entram.

## Limites conhecidos

- O contato de um colega aparece com máscara, mas o e-mail de cadastro aparece inteiro para todos da instalação.
- Quem tem conta de responsável pode pôr número de qualquer país no próprio perfil. Limite os países na conta da Twilio.
- O Supabase precisa exigir confirmação de e-mail. Deixe o login por senha desligado.
- O endereço de entrada pode aparecer no registro de acesso da hospedagem. Por isso, prefira também o token ou a assinatura.
- Um aviso entregue pelo provedor logo antes de o processo cair pode sair de novo. Entre avisar duas vezes e não avisar, escolhemos avisar.
- Trocar `FEEDONCALL_CHAVE_CIFRA` exige gravar as credenciais de novo. Não há troca gradual de chave.

## Se algo vazar

| Vazou | Faça |
| --- | --- |
| Endereço ou token de origem | Integrações, abra a origem e gere outro. O anterior para na hora |
| Credencial de canal | Revogue no provedor e grave a nova |
| `FEEDONCALL_SEGREDO_LINKS` | Troque. Todo link já enviado deixa de valer |
| `CRON_SECRET` | Troque no ambiente e publique de novo |
| `FEEDONCALL_CHAVE_CIFRA` | Troque, revogue as credenciais nos provedores e grave outras |
