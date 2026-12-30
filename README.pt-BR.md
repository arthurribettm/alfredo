[English](README.md) · [Português](README.pt-BR.md)

<img src="docs/assets/alfredo-icon.png" width="96" alt="Mascote Alfredo">

# Alfredo

![CI](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg) ![MIT](https://img.shields.io/badge/license-MIT-blue.svg)

Um robô de teste, feito com Playwright e TypeScript, que responde a uma pergunta antes de uma entrega: a versão pode sair?

Há dois robôs aqui:

- **Para o seu sistema, use a pasta [`starter/`](starter/).** É uma pasta pequena: você copia e preenche com as suas telas. [Como](#use-no-seu-sistema).
- **O Harborline é a demonstração.** Um robô escrito para um sistema fictício, com painel. Ele mostra o que a ideia consegue achar; não é para copiar.

Esta versão pública foi feita do zero, com IA escrevendo boa parte do código, para mostrar as ideias por trás do robô que criei e rodo no trabalho.

## Veja funcionando

**[Abrir o painel](https://arthurribettm.github.io/alfredo/pt/)** da demonstração, gerado de novo pelo GitHub Actions.

![A entrada do painel: o Alfredo diz que a versão 4.3 não pode sair e oferece três escolhas](docs/assets/dashboard-v3/entry-pt-desktop.png)

![A página de problemas: a lista dos problemas novos ao lado do detalhe de um deles, com a captura](docs/assets/dashboard-v3/problems-pt-desktop.png)

![A página de telas: um quadrado por tela, agrupado por módulo, marcado onde há problema](docs/assets/dashboard-v3/screens-pt-desktop.png)

## Rode a demonstração

O Harborline é um sistema de atacado com 108 telas em três ambientes. O robô roda contra ele e publica um painel, em português e em inglês, com o que quebrou, o que era esperado, o que apareceu e uma captura. O Harborline é em inglês, então as capturas dele também são.

```bash
npm ci
npx playwright install chromium
npm run harborline   # sobe os três ambientes, roda o robô e desliga
npm run dashboard    # gera site/index.html (em português: site/pt/index.html)
npm run score        # compara o teste às cegas congelado com o gabarito
```

**Num teste às cegas, ele achou 20 dos 26 defeitos plantados.** Achou ainda 4 problemas reais que ninguém plantou e não deu alarme falso na versão sem os defeitos plantados; levantou só uma dúvida sobre a especificação, marcada para revisão. Deixou passar 6, e o painel explica por quê.

Leia isso com cuidado: o Harborline é fictício e foi feito com IA. Uma sessão criou o sistema e escondeu os defeitos; outra sessão do mesmo modelo escreveu o robô tendo a [especificação](docs/harborline-spec.md) e o sistema rodando para explorar, sem ver o código nem a lista de defeitos. Defeitos plantados não mostram como ele se sairia num sistema de verdade.

O teste às cegas fica guardado sem alteração em [`results-blind/`](results-blind/README.md). Para pontuar uma rodada nova: `npm run score -- --run results/harborline/run.json`. Detalhes: [relatório do robô](docs/part1b-report.md), [relatório do painel](docs/part2-report.md), [formato da rodada](docs/run-format.md).

### Harborline, o sistema de teste

Um ERP de atacado fictício, feito para ser testado: `npm run erp` abre só ele. Veja a [especificação](docs/harborline-spec.md) e o [relatório](docs/part1a-report.md).

![Painel inicial do Harborline](docs/assets/harborline/dashboard.png)

## Use no seu sistema

Copie a pasta [`starter/`](starter/) para onde quiser. Ela traz um catálogo de telas com dois exemplos, um sisteminha de exemplo para experimentar e instruções para agentes de IA ([`AGENTS.md`](starter/AGENTS.md), em inglês). Se alguém do time está começando em testes, entregue a [passagem para quem vai testar](starter/HANDOFF-FOR-TESTERS.pt-BR.md).

```bash
npm install
npx playwright install chromium
cp .env.example .env              # conta de teste
npm run example                   # em outro terminal: o sistema de exemplo
npm run screen -- order-list      # uma tela
npm run module -- sales           # um módulo
npm run all                       # tudo
npm run validate                  # confere o catálogo sem abrir navegador
```

| Passo | O que precisa |
|---|---|
| 1. Pegar a pasta | Git, ou o ZIP do GitHub |
| 2. Instalar | Node.js 20.12 ou mais novo e acesso para baixar os pacotes e o Chromium |
| 3. Experimentar o exemplo | Dois terminais |
| 4. Apontar para o seu sistema | O endereço de um ambiente de teste, uma conta de teste e permissão para automatizar |
| 5. Escolher as telas | O seu roteiro de teste manual ou o menu, e alguém que conheça as regras do negócio |
| 6. Escrever os itens | Uma ferramenta de IA para código, ou um editor de texto e as ferramentas do navegador |
| 7. Agendar | Uma máquina que alcance o sistema e esteja ligada no horário, com Agendador de Tarefas, cron ou CI |
| 8. Tratar as falhas | Alguém que leia e registre os bugs |

Deixei os tempos de fora porque não medi. As explicações mais longas estão no [guia](guide/README.md) (em inglês).

### Como ele lê uma falha

| Primeira tentativa | Segunda tentativa | Vira |
|---|---|---|
| Passou | Não precisa | Passou |
| Falhou | Passou | Instável: passou na segunda vez e continua marcada |
| Falhou | Falhou, a tela está errada | Defeito do produto, com captura |
| Falha ambígua | Falhou de novo | Precisa de revisão, com evidência |
| Falha do robô | Falha do robô | Falha do robô, contada separada do produto |

A regra de cada caso, e como o classificador se saiu em 30 falhas inventadas: [como funciona](docs/how-it-works.pt-BR.md). Lá também está o robô menor, que testa sites públicos de treino.

## Como uso no trabalho

No trabalho, criei um robô privado que cobre mais de 400 telas em três ambientes. Ele roda agendado nos dias úteis, tenta de novo a tela que falhou e separa defeito do produto de falha do próprio robô. A maior parte do código foi escrita com IA, sob minha direção.

Nada daqui vem de lá: nem código, nem dados, nem telas da empresa.

## Limites

- Ele só confere o que está escrito. Uma rodada verde não quer dizer que o sistema não tem defeito.
- Serve para sistemas web, no navegador. Login que pede código do celular ou captcha não é tratado.
- A tela que falha é tentada duas vezes, então um passo que cria ou envia algo pode acontecer duas vezes. Use ambiente de teste e dados descartáveis.
- A `starter/` não tem painel: ela entrega o texto no terminal, JSON, um CSV por dia e capturas das falhas.
- O teste às cegas usou um sistema fictício e defeitos plantados. Ele não mostra como o robô se sairia num sistema de verdade.
- É um projeto de referência, não um produto para instalar e esquecer. Só automatize o que você tiver permissão.
