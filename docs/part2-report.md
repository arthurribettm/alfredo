# Harborline parte 2: junção, placar e painel

## Como rodar

| Comando | O que faz |
| --- | --- |
| `npm run harborline` | Sobe os três ambientes, roda o robô e desliga. Saída em `results/harborline/`. |
| `npm run harborline -- --clean` | O mesmo, no sistema sem os defeitos plantados. |
| `npm run score` | Compara a rodada com o gabarito (padrão: `results-blind/run.json`). |
| `npm run dashboard` | Gera o painel em `site/` (usa a última rodada local; sem ela, a rodada às cegas). |
| `npm run screenshots:panel` | Abre o painel nos dois idiomas, em 1366 e 390 px, testa teclado, rolagem e console, e tira as capturas. |

## Decisões

- O robô foi copiado de `robot-blind` sem mudar o código dele. Única mudança fora: um gancho `inspect?` em `src/runner.ts`.
- `results-blind/` tem a rodada de 29/12/2026 (run.json, 72 capturas). Nenhum script escreve lá.
- O gabarito está em `eval/harborline-answer-key.json`; um teste garante que nada em `src/` o lê.
- Critério do placar em `eval/harborline-criterion.json` (tela e tipo de falha).
- Painel: páginas HTML estáticas geradas por `scripts/panel/build.ts`, em inglês (`site/`) e português (`site/pt/`), que funcionam sem JavaScript. Cada achado tem sua página (`problem-F-….html`). Fonte local (Public Sans, SIL OFL).
- O painel do robô menor (loja) passou para `npm run dashboard:shop`. `demo` e `screenshots` não mudaram.
- **Mudei o `.github/workflows/alfredo.yml`:** o job do robô agora roda `harborline` e `dashboard`, sem os passos de histórico e triagem. Os gatilhos são os mesmos. Vale conferir antes do push.

## Medidas

| Medida | Valor |
| --- | --- |
| Rodada completa a partir deste repositório | 156,9 s, `no-go`, 37 achados |
| Rodada no sistema limpo | 131,0 s, 108 telas, 926 checagens de regra por ambiente |
| Achados na rodada às cegas | 37: 15 novos no staging (5 altos), 20 já em produção, 1 corrigido, 1 dúvida da especificação |
| `npm run check` | 107 de 107 testes passam |
| `npm run eval` | passa, sem regressão |

## Placar

`npm run score` chega aos números conferidos à mão, na rodada às cegas e na rodada nova: **20 de 26**, 4 problemas não plantados, nenhum achado sem explicação, 1 `needs-review` (F-acfe1c6c).

Duas ressalvas:

- O critério foi escrito **depois** de ver a rodada às cegas. Ele torna a conta repetível, mas não é uma prova independente.
- F-6ad43613 e F-97cc10fe contam para R01 e para X3. R01 também é encontrado por F-6ada700f, sozinho.

No sistema limpo, nos três ambientes: 6 achados, sendo os 4 problemas reais e a dúvida da especificação. **Nenhum alarme falso**, agora também em staging e development.

## Falhas do robô (não consertadas)

| Defeito | Por que escapou |
| --- | --- |
| R04 | O fluxo de pedido envia uma linha só; o defeito precisa de três ou mais. |
| R06 | O cliente tem prazo de 15 dias, então o vencimento cai no mesmo mês. |
| R07 | O relatório de vencidos só é recalculado como admin. |
| R11 | Só um registro por tela é aberto, e o fornecedor visitado tinha notas. |
| R18 | Os pedidos enviados há exatos 31 dias são de uma filial que o usuário de vendas não vê. |
| R20 | Só tenta uma entrega pesada demais, nunca a carga somada no mesmo dia. |

## Problemas do sistema que ninguém plantou (não consertados)

1. Editar pedido aceita data no passado.
2. Criar uma contagem de estoque não vai para a auditoria.
3. 8 de 1357 linhas de pedido arredondam 1 centavo errado (ponto flutuante).
4. A fatura INV-00346 recebeu pagamento maior que o saldo (dados gerados).

## Painel: o que conferi

- 1366 e 390 px sem rolagem lateral, nos dois idiomas; a entrada também sem rolagem vertical em 1366x768. Capturas em `docs/assets/dashboard-v3/`.
- Teclado (pular para o conteúdo, Tab até a linha, Enter), lista e detalhe em duas etapas no celular, um resumo por vez na planta e console sem erros.
- Testes: números vindos dos dados, texto reserva nos dois idiomas, nenhum link quebrado e nenhuma frase em inglês nas páginas em português.

## O que não testei

- O workflow alterado não rodou no GitHub. Sem push, merge ou deploy.
- Só Chromium. Sem Firefox, Safari, celular físico ou leitor de tela.
- Contraste não passou por uma ferramenta de auditoria na página renderizada.
- Não há `PRODUCT.md`/`DESIGN.md`; usei o pedido como contexto do produto, sem a entrevista do `impeccable`.
- O tempo de um minuto para o visitante não foi testado com uma pessoa.

## Limite do resultado

Harborline é fictício e feito com IA. Robô e sistema vieram do mesmo modelo, em sessões separadas, e os defeitos são sintéticos. 20 de 26 não prova desempenho num sistema real.
