# Rode a demonstração

[Voltar ao README](../README.pt-BR.md)

O Harborline é um sistema de atacado com 108 telas em três ambientes. O robô roda contra ele e publica um painel, em português e em inglês, com o que quebrou, o que era esperado, o que apareceu e uma captura. O Harborline é em inglês, então as capturas dele também são.

```bash
npm ci
npx playwright install chromium
npm run harborline   # sobe os três ambientes, roda o robô e desliga
npm run dashboard    # gera site/index.html (em português: site/pt/index.html)
npm run score        # compara o teste às cegas congelado com o gabarito
```

**Num teste às cegas, ele achou 20 dos 26 defeitos plantados.** Achou ainda 4 problemas reais que ninguém plantou e não deu alarme falso na versão sem os defeitos plantados; levantou só uma dúvida sobre a especificação, marcada para revisão. Deixou passar 6, e o painel explica por quê.

Leia isso com cuidado: o Harborline é fictício e foi feito com IA. Uma sessão criou o sistema e escondeu os defeitos; outra sessão do mesmo modelo escreveu o robô tendo a [especificação](harborline-spec.md) e o sistema rodando para explorar, sem ver o código nem a lista de defeitos. Defeitos plantados não mostram como ele se sairia num sistema de verdade.

O teste às cegas fica guardado sem alteração em [`results-blind/`](../results-blind/README.md). Para pontuar uma rodada nova: `npm run score -- --run results/harborline/run.json`. Detalhes: [relatório do robô](part1b-report.md), [relatório do painel](part2-report.md), [formato da rodada](run-format.md).

## Harborline, o sistema de teste

Um ERP de atacado fictício, feito para ser testado: `npm run erp` abre só ele. Veja a [especificação](harborline-spec.md) e o [relatório](part1a-report.md).

![Painel inicial do Harborline](assets/harborline/dashboard.png)
