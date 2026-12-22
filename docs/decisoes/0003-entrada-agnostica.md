# 0003. A entrada aceita qualquer ferramenta

Data: 2026-12-22. Estado: aceita.

**Contexto.** O Command Center lia problemas da Dynatrace. O Feed on-call precisa receber de qualquer ferramenta de observabilidade.

**Decisão.** Cada conector é uma função pura que recebe corpo e cabeçalhos e devolve uma lista no formato interno (`Sinal`). Quando a ferramenta deixa escrever o corpo, damos o modelo pronto. Quando não deixa, lemos o formato dela. O que não está no catálogo usa o formato próprio ou o mapeador.

**Consequências.** Ferramenta nova custa uma função, um exemplo e um teste. O endereço funciona como credencial porque SNS e Azure não mandam cabeçalho próprio; por isso ele é longo, aparece uma vez e pode ser trocado.

**Limite.** OTLP só em JSON. Exportador em protobuf precisa de `encoding: json` no Collector.
