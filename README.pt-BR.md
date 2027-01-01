[English](README.md) · [Português](README.pt-BR.md)

<img src="docs/assets/alfredo-icon.png" width="96" alt="Mascote Alfredo">

# Alfredo

![CI](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg) ![MIT](https://img.shields.io/badge/license-MIT-blue.svg)

Um robô de teste, feito com Playwright e TypeScript, que responde a uma pergunta antes de uma entrega: a versão pode sair?

Há dois robôs aqui:

- **Para o seu sistema, use a pasta [`starter/`](starter/).** Ela confere as telas e os fluxos que você lista num catálogo JSON. [Como](#use-no-seu-sistema).
- **O Harborline é a demonstração.** Ele acrescenta verificações de regras de negócio escritas em TypeScript. O Harborline achou 20 dos 26 defeitos plantados num teste às cegas.

Esta versão pública foi feita do zero, com IA escrevendo boa parte do código, para mostrar as ideias por trás do robô que criei e rodo no trabalho.

## Veja funcionando

**[Abrir o painel](https://arthurribettm.github.io/alfredo/pt/)** da demonstração, gerado de novo pelo GitHub Actions.

![A entrada do painel: o Alfredo diz que a versão 4.3 não pode sair e oferece três escolhas](docs/assets/dashboard-v3/entry-pt-desktop.png)

A demonstração é o Harborline, um sistema fictício com 108 telas. Num teste às cegas, o robô achou 20 dos 26 defeitos plantados. [Como rodar e o que isso quer dizer](docs/demo.pt-BR.md).

## Use no seu sistema

Copie a pasta [`starter/`](starter/) para onde quiser. Com Node.js 20.12 ou mais novo:

```bash
npm install
npx playwright install chromium
cp .env.example .env    # conta de teste
npm run example         # em outro terminal: o sistema de exemplo
npm run all             # tudo, com relatório em results/report.html
npm run doctor          # se algo não funcionar: diz o que arrumar
```

Depois troque o endereço e as telas em `screens.config.json`. [Primeiros passos](starter/README.pt-BR.md) · [do zero à rotina](docs/use-it.pt-BR.md).

## O que ele faz

![Como funciona: o Alfredo abre cada tela da sua lista, usa como uma pessoa, tenta de novo quando falha e decide se a culpa é do produto, do robô ou se precisa de uma pessoa. Depois escreve o relatório.](docs/assets/how-it-works-pt.png)

- Relatório em HTML: o que quebrou, o esperado, o que apareceu, a captura e o que mudou desde a última rodada.
- Vários ambientes na mesma rodada, com a diferença entre eles.
- Fluxos que criam, acham, editam e apagam o próprio registro, com marca única e limpeza mesmo quando o teste falha.
- Roda por tela, módulo, ambiente ou só o que falhou; em paralelo, com trava para telas que não podem rodar juntas.
- Resumo para um webhook e código de saída que pode barrar uma entrega.
- Agendamento pronto para editar: GitHub Actions e Agendador de Tarefas do Windows.
- Uma ferramenta de IA monta os itens a partir de um teste gravado, seguindo o [`AGENTS.md`](starter/AGENTS.md) (em inglês).

Tudo é opcional: sem configurar nada, ele só abre as telas e confere.

## Como uso no trabalho

No trabalho, criei um robô privado que cobre mais de 400 telas em três ambientes. Ele roda agendado nos dias úteis, tenta de novo a tela que falhou e separa defeito do produto de falha do próprio robô. A maior parte do código foi escrita com IA, sob minha direção.

Nada daqui vem de lá: nem código, nem dados, nem telas da empresa.

## Limites

- Ele só confere o que está escrito. Uma rodada verde não quer dizer que o sistema não tem defeito.
- Serve para sistemas web, no navegador. Login que pede código do celular ou captcha não é tratado.
- A tela que falha é tentada duas vezes, então um passo que cria ou envia algo pode acontecer duas vezes. Use ambiente de teste e dados descartáveis.
- A limpeza não roda se o processo for encerrado no meio. O registro que sobrar tem o nome começando por `alfredo-`.
- O teste às cegas usou um sistema fictício e defeitos plantados. Ele não mostra como o robô se sairia num sistema de verdade.
- É um projeto de referência, não um produto para instalar e esquecer. Só automatize o que você tiver permissão.
