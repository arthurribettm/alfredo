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

A regra de cada caso, e como o classificador se saiu em 30 falhas inventadas: [como funciona](docs/how-it-works.pt-BR.md). Lá também está o robô menor, que testa sites públicos de treino.

## Harborline, o sistema de teste

Um ERP de atacado fictício, feito para ser testado: `npm run erp` abre só ele. Veja a [especificação](docs/harborline-spec.md) e o [relatório](docs/part1a-report.md).

![Painel inicial do Harborline](docs/assets/harborline/dashboard.png)

## De onde ele vem

No trabalho, criei um robô privado que cobre mais de 400 telas em três ambientes. Este foi feito do zero para mostrar as mesmas ideias, sem código, dados ou telas da empresa.

É um projeto de referência, não um produto para instalar e esquecer. Para testar no seu sistema, comece pelo [guia](guide/README.md) (em inglês), use contas de teste e só automatize o que você tiver permissão para automatizar.
