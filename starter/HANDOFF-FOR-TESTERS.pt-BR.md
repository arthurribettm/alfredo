# Passagem para quem vai testar

[English](HANDOFF-FOR-TESTERS.md)

Para quem está nas primeiras semanas de teste. Não precisa saber programar.

## O que o robô faz

Ele abre cada tela da lista num navegador de verdade, entra no sistema, faz as ações que você descreveu e confere o que você disse que precisa estar lá. Se algo falha, tenta mais uma vez, guarda uma captura e diz qual conferência falhou.

Ele só confere o que está escrito na lista. Resultado verde não quer dizer que a tela está certa, quer dizer que aquelas conferências passaram. Você continua testando na mão.

| Palavra | O que é |
|---|---|
| Tela | Um item do `screens.config.json` |
| Módulo | Um grupo de telas, como `sales` |
| Ambiente | Uma instalação do sistema, como teste ou homologação |
| Seletor | O endereço de um botão ou campo dentro da página |

## Primeiro dia

1. Peça a quem lidera o time: o endereço do ambiente de teste, uma conta de teste e qual módulo é seu.
2. Instale o [Node.js](https://nodejs.org) (20.12 ou mais novo) e uma ferramenta de IA para código que a empresa permita.
3. Abra um terminal nesta pasta e rode:
   ```bash
   npm install
   npx playwright install chromium
   ```
   No Windows, se o PowerShell recusar, escreva `npm.cmd` e `npx.cmd`.
4. Copie o `.env.example` para `.env`.
5. Experimente no exemplo, para ver funcionando antes de mexer no sistema de verdade. Num terminal: `npm run example`. Em outro: `npm run all`. Devem aparecer 2 aprovadas (`2/2 passed`).
6. Abra o `screens.config.json` ao lado do exemplo e ache de onde vem "3 orders listed". Na mesma linha, troque `"count": 3` por `"count": 4` (o texto da descrição não muda o teste), rode `npm run screen -- order-list`, leia a falha e volte como estava.

## Gravar um teste manual e virar script

1. Escreva o teste antes: onde começa, o que você faz, o que precisa ser verdade no fim.
2. Faça uma vez na mão. Se não funciona na mão, registre isso e pare.
3. Rode `npx playwright codegen <endereço do sistema de teste>`, faça o teste de novo e copie o código que ele escreveu.
4. **Tire a senha desse código.** Ele grava tudo o que você digita.
5. Entregue à sua ferramenta de IA o código e o resultado esperado, e diga: "siga tasks/test-from-recording.md".
6. Veja rodando: `npm run screen -- <nome> --headed`.
7. Leia o item que ela escreveu. Se não souber explicar uma linha, pergunte à IA. Depois pergunte a uma pessoa.

## Checklist antes de entregar

- [ ] `npm run validate` diz que o catálogo está certo (`Catalog OK`).
- [ ] A tela passa 5 vezes seguidas.
- [ ] Quebrei uma conferência de propósito e vi falhar com uma mensagem que eu entendo.
- [ ] As conferências provam o resultado, não só que a página abriu.
- [ ] Não há senha, token nem dado real de cliente nos arquivos.
- [ ] O teste roda de novo sem precisar limpar nada na mão.
- [ ] Anotei o que o teste não cobre.

## Quando uma tela falha

1. Abra a captura em `results/screenshots/`.
2. Faça a mesma coisa na mão.
3. Quebrou na mão também: é bug. Registre com os passos, o que você esperava, o que aconteceu e a captura.
4. Funciona na mão: o teste provavelmente está desatualizado. Siga o [tasks/why-it-failed.md](tasks/why-it-failed.md).

Não deixe um teste vermelho verde apagando a conferência.

## Quando chamar alguém

- O login falha e a sua senha funciona na mão em outro lugar.
- Muitas telas falham ao mesmo tempo.
- O teste criaria, apagaria, pagaria ou enviaria algo e você não tem certeza de que o dado é descartável.
- Você não sabe se o que está vendo é bug ou regra do negócio.
- O único endereço que você tem é o de produção, ou você não sabe se pode automatizar aquele sistema.
- A IA quer mudar arquivos em `src/`.
- Você tentou por 30 minutos e ainda não entendeu. Leve o que já tentou.

Capturas e resultados podem mostrar dados reais. Não cole em ferramenta que a empresa não aprovou.
