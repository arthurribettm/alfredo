[English](README.md) · [Português](README.pt-BR.md)

# Primeiros passos

Você precisa do Node.js 20.12 ou mais novo. Nesta pasta:

```bash
npm install
npx playwright install chromium
cp .env.example .env    # conta de teste
npm run example         # em outro terminal: o sistema de exemplo
npm run all             # depois abra results/report.html
```

Deu errado? `npm run doctor` diz o que arrumar. No PowerShell do Windows, se os scripts estiverem bloqueados, use `npm.cmd` e `npx.cmd`.

## Quebre uma conferência de propósito

Conferência que nunca falha não prova nada. Abra `http://localhost:4599/defect/on`, rode `npm run all`, leia o relatório, abra `/defect/off` e rode `npm run failed`. Nas suas telas: mude um valor esperado, veja falhar e desfaça.

## Tire a senha da gravação

`npx playwright codegen <endereço>` anota tudo o que você digita, **inclusive a senha**. Apague as linhas do login antes de colar o código em qualquer lugar: o robô entra sozinho com a conta do `.env`. Depois entregue a gravação a uma ferramenta de IA junto com [tasks/test-from-recording.md](tasks/test-from-recording.md) (em inglês).

## O seu sistema

Troque `baseUrl`, `auth` e `screens` em `screens.config.json`. Use um ambiente de teste e uma conta de teste que você tenha permissão para automatizar. Todos os comandos e campos: [AGENTS.md](AGENTS.md) (em inglês). Apague `example/` quando não precisar mais.
