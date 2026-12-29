[English](README.md) · [Português](README.pt-BR.md)

<img src="docs/assets/alfredo-icon.png" width="96" alt="Mascote Alfredo">

# Alfredo

![CI](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg) ![MIT](https://img.shields.io/badge/license-MIT-blue.svg)

Um robô de teste, feito com Playwright e TypeScript, que responde a uma pergunta antes de uma entrega: a versão pode sair? Esta versão pública foi feita do zero, com IA escrevendo boa parte do código, para mostrar as ideias por trás do robô que criei e rodo no trabalho.

![A entrada do painel: o Alfredo diz que a versão 4.3 não pode sair e oferece três escolhas](docs/assets/dashboard-v3/entry-pt-desktop.png)

Ele roda contra o Harborline, um sistema de atacado com 108 telas em três ambientes, e depois publica um painel, em português e em inglês, com o que quebrou, o que era esperado, o que apareceu e uma captura. O Harborline é em inglês, então as capturas dele também são.

**Num teste às cegas, ele achou 20 dos 26 defeitos plantados.** Achou ainda 4 problemas reais que ninguém plantou e não deu alarme falso na versão sem os defeitos plantados; levantou só uma dúvida sobre a especificação, marcada para revisão. Deixou passar 6, e o painel explica por quê.

Leia isso com cuidado: o Harborline é fictício e foi feito com IA. Uma sessão criou o sistema e escondeu os defeitos; outra sessão do mesmo modelo escreveu o robô tendo a [especificação](docs/harborline-spec.md) e o sistema rodando para explorar, sem ver o código nem a lista de defeitos. Defeitos plantados não mostram como ele se sairia num sistema de verdade.

```bash
npm ci
npx playwright install chromium
npm run harborline   # sobe os três ambientes, roda o robô e desliga
npm run dashboard    # gera site/index.html (em português: site/pt/index.html)
npm run score        # compara o teste às cegas congelado com o gabarito
```

O teste às cegas fica guardado sem alteração em [`results-blind/`](results-blind/README.md). Para pontuar uma rodada nova: `npm run score -- --run results/harborline/run.json`. Detalhes: [relatório do robô](docs/part1b-report.md), [relatório do painel](docs/part2-report.md), [formato da rodada](docs/run-format.md).

**[Abrir o painel](https://arthurribettm.github.io/alfredo/pt/)**, gerado de novo pelo GitHub Actions.

![A página de problemas: a lista dos problemas novos ao lado do detalhe de um deles, com a captura](docs/assets/dashboard-v3/problems-pt-desktop.png)

![A página de telas: um quadrado por tela, agrupado por módulo, marcado onde há problema](docs/assets/dashboard-v3/screens-pt-desktop.png)

## Como ele lê uma falha

| Primeira tentativa | Segunda tentativa | Vira |
|---|---|---|
| Passou | Não precisa | Passou |
| Falhou | Passou | Instável: passou na segunda vez e continua marcada |
| Falhou | Falhou, a tela está errada | Defeito do produto, com captura |
| Falha ambígua | Falhou de novo | Precisa de revisão, com evidência |
| Falha do robô | Falha do robô | Falha do robô, contada separada do produto |

A classificação usa a etapa e a evidência que cada checagem registra. Uma verificação que não bate ou um erro HTTP não aceito é defeito. Tempo esgotado, erro de navegação, controle que sumiu e exceção inesperada pedem revisão, porque a causa pode ser o produto ou a automação. Navegador ou página fechados ou travados, seletor inválido ou passo mal configurado são erro do robô. Um erro HTTP aceito de propósito só passa se o sinal de tela carregada aparecer; sem ele, pede revisão. Essa classificação é um ponto de partida, não um diagnóstico.

### Avaliação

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

![Detalhe de uma lista de produtos com defeito: todos os produtos mostram a mesma foto](docs/assets/failure-detail.png)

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

`ALFREDO_MODULE=shopping` escolhe o módulo pela variável de ambiente. Sem nada, roda tudo. Cada rodada atualiza `results/AAAA-MM-DD.csv`; `npm run report:pdf` gera o painel e salva `reports/dashboard.pdf`. Com `ALFREDO_WEBHOOK_URL`, o resumo da rodada é enviado em JSON; sem ela, sai no terminal.

## Harborline, o sistema de teste

Um ERP de atacado fictício, feito para ser testado: `npm run erp` abre só ele. Veja a [especificação](docs/harborline-spec.md) e o [relatório](docs/part1a-report.md).

![Painel inicial do Harborline](docs/assets/harborline/dashboard.png)

## A versão de produção

Criei o Alfredo no trabalho para fazer os testes de regressão de um sistema de negócio. Uma rodada completa passa por mais de 400 telas em três ambientes.

Ele roda pelo Agendador de Tarefas do Windows nos dias úteis. Quem opera pode rodar um módulo, vários módulos, uma lista de telas ou tudo. Cada tela que falha é tentada mais uma vez. Falha da aplicação que se repete vira defeito do produto; falha do robô tem um status próprio e não conta contra o produto. "Não rodou" é diferente de "falhou".

Todo defeito tem uma captura como evidência. Cada rodada gera um relatório em HTML, um PDF, uma planilha da equipe atualizada pelos nomes das colunas e um resumo no chat. Rodar de novo no mesmo dia atualiza a mesma planilha. O site interno e o PDF têm temas de época. As credenciais ficam no cofre do sistema operacional e nunca aparecem nos registros. As entregas são empacotadas a partir de uma lista explícita de arquivos.

## Por que criei

Eu queria um jeito repetível de checar telas que as pessoas usam todo dia e de dar à equipe uma evidência clara quando algo quebra. Este repositório público me deixa explicar a abordagem com um código que qualquer pessoa pode rodar contra sites de treino.

## Limitações

Este é um projeto de referência pequeno, não o sistema de produção. O catálogo cobre poucas páginas públicas de demonstração, e os relatórios e exportações são mais simples de propósito. Use contas de teste, revise as capturas antes de compartilhar e adapte as checagens a um site que você tenha permissão para automatizar.

## Guia

O [guia](guide/README.md) (em inglês) explica como mapear telas, escrever checagens, agendar rodadas e ler o painel.
