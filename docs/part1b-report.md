# Harborline parte 1B: relatório

Rodada completa de 29/12/2026: 108 telas nos três ambientes, 1035 checagens por ambiente. **Decisão: `no-go`** para liberar staging (4.3).

Como rodar: `npm.cmd run harborline` (opções e formato do arquivo em `docs/run-format.md`). Saída em `results/harborline/run.json`.

## Duração e repetibilidade

Paralelismo 3, um navegador. Duas rodadas completas seguidas: 163,2 s e 155,4 s, com os mesmos 37 achados (mesmos ids, classificações e ambientes) e nenhum `robot-error`. Na última: production 43,8 s, staging 59,1 s, development 41,4 s. Staging é o mais lento por causa de um endpoint de 3,5 s e das retentativas.

## Checagens por tipo

| Tipo | Quantidade | O que cobre |
| --- | --- | --- |
| screen | 109 | Toda tela aberta no navegador: erro de console, 5xx, conteúdo, rótulos das notas de versão. |
| calc | 59 | Contas refeitas a partir dos registros: linhas e totais de pedido, limites de desconto, faturas, vencimentos, atraso, crédito, devoluções, estoque, compras, ocupação, entregas, frota, auditoria e 24 regras de relatórios. |
| list | 191 | Paginação, totais e ordenação em 45 listas, filtro em 19, busca em 27, intervalo de datas em 10. |
| permission | 534 | Acesso por perfil às telas (413), ações oferecidas e aceitas (68), recusa de criação, isolamento por filial (16), login. |
| validation | 26 | Valor aceito e primeiro recusado: crédito, quantidades, descontos, datas, pagamento, expedição, estoque, transferência, cadastros, recebimento, entrega, devolução, senha. |
| flow | 8 | Pedido até pagamento, recusas e cancelamento, bloqueio por atraso, compra até estoque, aprovação de compra, transferência, contagem, preço e busca. |
| health | 108 | Seis visitas por tela na mesma sessão: falha, resposta que muda, lentidão (mais de 5x a tela mediana e de 1 s). |

Cada checagem que falha é repetida: falhou duas vezes é `defect`, uma é `unstable`. Sem como decidir pela especificação é `needs-review`. Falha do próprio robô é `robot-error`.

## Decisão

Regra: `no-go` quando um defeito confirmado em staging é novo (não está em production) com severidade alta ou média, ou tem severidade alta mesmo existindo em production; `review` quando há outro defeito, `unstable`, `needs-review` ou `robot-error` em staging, ou quando staging e production não rodaram por completo; senão `go`.

Resultado: `no-go` com 32 motivos (listados em `run.json`, em `decision.reasons`).

Comparação: 15 achados novos em staging, 20 já em production, 1 corrigido em staging (intervalo de datas), 0 só em development.

## Achados por ambiente

| Ambiente | Total | Defeitos altos | Defeitos médios | needs-review |
| --- | --- | --- | --- | --- |
| production 4.2 | 22 | 17 | 4 | 1 |
| staging 4.3 | 36 | 22 | 13 | 1 |
| development 4.4 | 17 | 13 | 3 | 1 |

P = production, S = staging, D = development.

| Achado | Regra violada | Classificação | Severidade | Ambientes |
| --- | --- | --- | --- | --- |
| F-7d6883ed | Available credit is limit - unpaid balances - confirmed orders | defect | high | -S- |
| F-49611590 | Payments never exceed what is due | defect | high | PSD |
| F-924692d5 | Status follows balance, due date and payments | defect | high | PS- |
| F-6ada700f | Invoice total equals the order total | defect | high | PSD |
| F-6ad43613 | Line total is quantity x price x (1 - discount) | defect | high | PSD |
| F-97cc10fe | Order total is lines - order discount + freight | defect | high | PSD |
| F-ae401d26 | Posting a count sets the stock to what was counted | defect | high | PSD |
| F-3d56e88b | Cancelling releases stock; confirming is refused when a condition fails | defect | high | PS- |
| F-f4b24dce | An order runs to delivery, return and payment with its effects everywhere | defect | high | PS- |
| F-ce138012 | An order runs to delivery, return and payment with its effects everywhere | defect | high | -S- |
| F-54714ff7 | A price change keeps order lines; new records are found | defect | high | PSD |
| F-4cf16c56 | A purchase reaches stock, receipts and on order | defect | high | -SD |
| F-35ca1fbe | A transfer moves what was actually received | defect | high | -SD |
| F-5f932ad5 | sales is only offered, and only allowed, their own actions on customers | defect | high | PS- |
| F-d229c160 | The server fails to answer /route-board | defect | high | PS- |
| F-c4ac4dcc | The server fails to answer /customers/ID/statement | defect | high | -S- |
| F-711794dc | Order discount of admin stops at 25% | defect | high | PSD |
| F-684d2281 | Order discount of sales stops at 10% | defect | high | PSD |
| F-53807bf3 | Line discount of admin stops at 25% | defect | high | PSD |
| F-6b0a39ab | Line discount of sales stops at 10% | defect | high | PSD |
| F-4c197b01 | The requested date is not in the past | defect | high | PSD |
| F-9158a66f | A receipt takes at most what is outstanding | defect | high | PS- |
| F-dbe6e1b4 | On order is what is outstanding on sent purchase orders | defect | medium | -SD |
| F-60e20078 | Every visit of a screen answers, the same way and without a noticeable wait | defect | medium | -S- |
| F-78927893 | Date ranges include both ends | defect | medium | P-- |
| F-55e7747e | Each filter lists exactly the matching records, with their totals | defect | medium | -SD |
| F-f8bbdd3b | Each filter lists exactly the matching records, with their totals | defect | medium | -S- |
| F-983d45b5 | Text search ignores case and matches part of the value | defect | medium | -S- |
| F-f7b1b5b8 | Columns sort numbers, dates and text in order | defect | medium | PSD |
| F-265af9b9 | Foot totals cover all matching records | defect | medium | -S- |
| F-8ec65d60 | Receivables ageing buckets by days past due | defect | medium | PS- |
| F-1c8fd386 | Receivables ageing buckets by days past due | defect | medium | PS- |
| F-4bc35167 | Exposure is unpaid invoices plus confirmed orders | defect | medium | -S- |
| F-fd301a03 | Exposure is unpaid invoices plus confirmed orders | defect | medium | -S- |
| F-1aa57b03 | Sales by month: shipped orders by shipment date | defect | medium | -S- |
| F-c1ee56b4 | Sales by month: shipped orders by shipment date | defect | medium | -S- |
| F-acfe1c6c | Is an invoice with only a credit note Open or Partially paid? | needs-review | low | PSD |

Alguns achados provavelmente têm a mesma causa e não foram unidos, porque violam regras ou telas diferentes: os dois de totais em listas; o crédito disponível no cliente e no relatório de exposição; a compra que não chega a "on order" e a conta de "on order"; as faixas d30 e d60; as colunas de vendas por mês.

A indisponibilidade intermitente de `/route-board` (503) também aparece como `unstable` na checagem de paginação em production e staging; foi unida ao achado de falha do servidor.

## Dúvidas da especificação

- Fatura só com nota de crédito e sem pagamento é "Open" ou "Partially paid"? Marcado `needs-review`.
- O desconto do pedido é descrito como percentual e como valor subtraído. O robô trata como percentual.
- Cliente sem exposição deve aparecer no relatório de exposição de crédito? O robô aceita as duas respostas.
- A seção 5 soma 108 telas; o pedido falava em 107. O catálogo tem 108.
- Quem pode ver algumas telas não está dito; nesses casos (`?` no catálogo) a permissão do perfil não é julgada.
- Observado nos dados, sem regra para julgar: o local L-0003 tem 1871 unidades para um máximo de 1600; o odômetro das manutenções de V-001 e V-018 não cresce com o tempo; há dois fornecedores com o mesmo nome.
- Observado no sistema: cada ambiente mantém só cerca de 200 sessões; as mais antigas passam a receber 401. A especificação não fala disso, então não é achado. O robô refaz o login, exceto em sessão que já alterou dados.

## Falsos alarmes corrigidos

| Falso alarme | Por que era do robô |
| --- | --- |
| Devoluções "Received" tratadas como erradas | A regra do robô lia mal a situação da devolução. |
| Fatura só com crédito como defeito | A especificação não decide; virou `needs-review`. |
| Busca que "não achava" o registro | O robô supunha que o id era pesquisável. |
| Lista vazia com `pages = 1` | A especificação não proíbe. |
| Filtro de data em relatórios | Muda os agregados, não as linhas. |
| Desconto do pedido zerado em todas as contas | O robô passava a linha em vez dos campos. |
| Faixas de idade e fornecedores somados errado | Nomes de faixa errados no robô; agrupamento por nome em vez do id. |
| Endereço de criação respondendo 405 | O endereço certo é `/x/new`. |
| Fluxos recusados (recebimento, cancelamento, valores) | O robô enviava linha incompleta, motivo inválido e centavos convertidos duas vezes. |

Dois problemas do robô que escondiam resultado, em vez de criar alarme:

- Depois de cerca de 200 logins, as checagens de saúde passavam sobre páginas 401. Agora há novo login.
- Quatro validações (quantidade e prazo de devolução, nova senha, conclusão de entrega) apontavam para telas inexistentes e eram puladas em silêncio. Os ids foram corrigidos, a rodada agora aborta nesse caso, e as quatro passam nos três ambientes.

## Avaliação (`npm.cmd run eval`)

O gate passa, mas o classificador acerta **25 de 30**, não 30. As cinco divergências já existiam: quatro casos saem como `needs-review` (button-removed-by-defect, accepted-404-broken-page, blank-screen-never-loads, stale-selector-after-redesign) e `connection-refused-unreachable-host` sai como `defect`. Nenhum defeito fica escondido (13 de 13 visíveis).

`crashed-page-tab` falhava porque o Chromium às vezes matava a aba sem o Playwright emitir o evento de queda (`Page.crash` e `chrome://crash`). Com `chrome://kill` não houve perda em 600 repetições, e a avaliação passou 26 vezes seguidas. Rótulo esperado e baseline não mudaram.

## O que não cobre

- As validações são enviadas pela API (recusa 422, explicação e dados inalterados). O robô não confere no navegador se o formulário recusado continua na tela com a mensagem ao lado do campo.
- Os relatórios de estoque parado e de faltas em transferência são abertos, mas não recalculados.
- A regra "toda alteração é auditada" só é conferida dentro dos fluxos.
- Lentidão é medida sem carga e de forma relativa; não é teste de desempenho.
- `/_local/reset` não é chamado durante a rodada, porque apaga as sessões de todos. A checagem de senha troca a de `purchasing.crest` e a restaura; se a rodada for interrompida nesse ponto, a senha fica trocada até um reset.
