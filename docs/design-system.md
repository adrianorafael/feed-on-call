# Design system do Feed on-call

O Feed on-call usa o design system do FeedSM que está no Figma. Quem trabalha nos dois produtos não deve notar a troca. Este documento diz o que vem de lá, o que o plantão acrescenta e como manter os dois iguais. A decisão está no [ADR 0002](decisoes/0002-identidade-do-feedsm.md).

## Onde vive

| Arquivo | O que tem | Quem muda |
|---|---|---|
| `app/feedsm.css` | Tokens, tema escuro, fontes e componentes base do FeedSM | Ninguém aqui. Copie de novo do FeedSM |
| `app/globals.css` | O que o plantão acrescenta, só com variáveis do tema | Este repositório |
| `components/ui.tsx` | Botão, campo, etiqueta, diálogo, abas, menu | Este repositório |
| `public/marca/` | Símbolo do FeedSM e o logotipo "Feed on-call" em curvas | Este repositório |

## Hierarquia

Cada tela responde a uma pergunta, e o título já é a resposta. "3 alertas esperam alguém" diz mais que "Painel".

1. **O que exige ação agora.** Alerta sem dono, com quem será avisado e em quanto tempo.
2. **Quem está cuidando.** Responsável e há quanto tempo.
3. **O que vem depois.** Trocas de turno e buracos na escala.
4. **Como estamos indo.** Números, sempre por último.

Cada tela tem no máximo um botão primário (Tinta). Vermelho sólido é só para P1. Nenhuma cor aparece sozinha: há sempre ícone, texto ou contagem de barras junto.

## As duas peças próprias

**Linha do plantão** (`components/linha-do-plantao.tsx`). Mostra turnos, substituições (tracejado) e buracos (vermelho claro, com "Ninguém"). O turno de agora é preenchido.

**Escada de escalonamento** (`Escada`, em `components/alerta.tsx`). Mostra os passos na vertical, com hora do que já foi e contagem do que falta. Para no instante em que alguém assume.

Nas duas, o ponto Brasa da marca marca o agora. Fora delas e do item atual da navegação, a cor Brasa não aparece.

## Cor por significado

| Significado | Tom | Onde |
|---|---|---|
| P1 | crítico sólido, quatro barras | etiqueta de prioridade |
| P2 | crítico claro, três barras | etiqueta de prioridade |
| P3 | alerta, duas barras | etiqueta de prioridade |
| P4 | neutro, uma barra | etiqueta de prioridade |
| Disparado | crítico | situação |
| Em atendimento | informação | situação |
| Adiado | alerta | situação |
| Resolvido | sucesso | situação |
| Silenciado | neutro | situação |

## Texto

- Botão diz o que acontece: "Assumir", "Abrir e avisar". O recado depois confirma com o mesmo verbo.
- Estado vazio diz o que vai aparecer ali e o que fazer.
- Erro diz o que houve e a saída, sem pedir desculpas.
- Hora como o FeedSM escreve: `22/12/2026 às 00:17`. Tempo relativo só onde a idade importa.

## Regras técnicas

- Nenhum atributo `style`, porque a CSP bloqueia. Desenho com medida variável é SVG com atributos.
- Nenhuma cor, espaço ou raio solto: só `var(--...)` e `--spacing(n)`.
- Alvo de toque de 44 px abaixo de 1024 px e em tela de toque. Densidade compacta no resto.
- Tabela vira lista abaixo de 768 px, com a classe `responsiva`.
- Diálogo é `<dialog>` nativo: foco preso, começa no primeiro campo, Esc fecha, foco volta a quem abriu. Se quem abriu sumiu, vai para o título.
- Movimento só na gaveta e nos estados, e respeita `prefers-reduced-motion`.

## Atualizar a partir do FeedSM

1. Copie `app/globals.css` do FeedSM para `app/feedsm.css`.
2. Rode `npm run build` e `npm run test:telas`.
3. Compare as telas nos dois temas.
