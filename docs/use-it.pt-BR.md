# Do zero à rotina

[Voltar ao README](../README.pt-BR.md)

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

Deixei os tempos de fora porque não medi. As explicações mais longas estão no [guia](../guide/README.md) (em inglês).

## Como ele lê uma falha

| Primeira tentativa | Segunda tentativa | Vira |
|---|---|---|
| Passou | Não precisa | Passou |
| Falhou | Passou | Instável: passou na segunda vez e continua marcada |
| Falhou | Falhou, a tela está errada | Defeito do produto, com captura |
| Falha ambígua | Falhou de novo | Precisa de revisão, com evidência |
| Falha do robô | Falha do robô | Falha do robô, contada separada do produto |

A regra de cada caso, e como o classificador se saiu em 30 falhas inventadas: [como funciona](how-it-works.pt-BR.md). Lá também está o robô menor, que testa sites públicos de treino.
