# Como o Alfredo funciona

[Voltar ao README](../README.pt-BR.md)

A classificação usa a etapa e a evidência que cada checagem registra. Uma verificação que não bate ou um erro HTTP não aceito é defeito. Tempo esgotado, erro de navegação, controle que sumiu e exceção inesperada pedem revisão, porque a causa pode ser o produto ou a automação. Navegador ou página fechados ou travados, seletor inválido ou passo mal configurado são erro do robô. Um erro HTTP aceito de propósito só passa se o sinal de tela carregada aparecer; sem ele, pede revisão. Essa classificação é um ponto de partida, não um diagnóstico.

## Avaliação

`npm run eval` roda 30 casos de ponta a ponta (`eval/cases.json`) pelo `runScreen`, contra um servidor HTTP local, e compara o classificador atual com a regra antiga, baseada em palavras-chave:

| Classificador | Acerto geral | Defeitos escondidos (`defect` -> `robot-error`) | Defeitos que continuam visíveis (`defect` ou `needs-review`) |
|---|---:|---:|---:|
| Classificador atual | 25/30 (83,3%) | 0/13 | 13/13 |
| Regra antiga de palavras-chave | 20/30 (66,7%) | 5/13 | 8/13 |

A regra antiga não tinha o estado `needs-review`, então não tinha como acertar os três casos com esse rótulo. A coluna de defeitos escondidos é a comparação mais justa.

Os rótulos esperados foram definidos pelo comportamento de cada caso antes de rodar o classificador (páginas lentas, botões removidos, texto de erro com a palavra "timeout", rotas 404 aceitas, erros no console, novas tentativas instáveis, seletores inválidos e abas fechadas ou travadas). Os cinco erros que restam no classificador atual ficam à vista, sem ajuste para sumirem: quatro tempos esgotados por elemento ausente ou tela em branco vão, por cautela, para `needs-review` (três defeitos e um seletor desatualizado), e uma navegação com conexão recusada sobe de `needs-review` para `defect`, porque a falha também dispara o monitor de rede. O CI roda `npm run eval` e quebra se um caso que passava deixar de passar ou se algum defeito ficar escondido.

**Limite:** os 30 casos são montados dentro deste repositório. Eles pegam regressão na lógica de classificação, mas não provam acerto em sistemas reais em produção.

O Playwright é usado como biblioteca para que o executor controle as sessões do navegador e reaproveite o login, mantendo o catálogo de telas, as novas tentativas, as evidências e os relatórios no próprio fluxo. Assim o mesmo executor testa vários ambientes sem precisar de um teste separado para cada tela.

No robô menor, cada defeito abre a checagem que falhou ao lado da captura:

![Detalhe de uma lista de produtos com defeito: todos os produtos mostram a mesma foto](assets/failure-detail.png)

## O robô menor, para sites públicos

A primeira versão do robô checa um catálogo de telas no SauceDemo e no the-internet.herokuapp.com. **Os resultados em vermelho são de propósito:** o SauceDemo planta defeitos na conta `problem_user`.

```bash
npm run robot
npm run dashboard:shop
```

Abra `site/index.html`. Dá para rodar um módulo, vários ou telas escolhidas:

```bash
npm run robot -- --module shopping
npm run robot -- --module shopping,checkout
npm run robot -- --screen login-page,cart
```

`ALFREDO_MODULE=shopping` escolhe o módulo pela variável de ambiente. Sem nada, roda tudo. Cada rodada atualiza `results/AAAA-MM-DD.csv`; `npm run report:pdf` gera o painel e salva `reports/dashboard.pdf`. Com `ALFREDO_WEBHOOK_URL`, o resumo da rodada é enviado em JSON. O código do robô menor está em [`starter/src/`](../starter/src/), o mesmo que você copia para [usar no seu sistema](../README.pt-BR.md#use-no-seu-sistema).
