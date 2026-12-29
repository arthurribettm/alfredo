/** The Portuguese of everything that comes out of a run: names, findings, values and steps. */

/** One per finding the robot is known to report; a new one falls back to what was expected and seen. */
export const PHRASES: Record<string, string> = {
  "F-7d6883ed": "Pedido confirmado não desconta do crédito disponível do cliente",
  "F-49611590": "A fatura INV-00346 recebeu mais do que o valor dela",
  "F-924692d5": "Fatura paga continua aparecendo como vencida",
  "F-6ada700f": "Total da fatura difere do total do pedido por centavos",
  "F-6ad43613": "Total da linha do pedido sai com 1 centavo errado",
  "F-97cc10fe": "Total do pedido sai com 2 centavos errados",
  "F-ae401d26": "Criar uma contagem de estoque não fica na auditoria",
  "F-3d56e88b": "Cancelar um pedido não libera o estoque reservado",
  "F-f4b24dce": "Fatura com o saldo quitado continua como parcialmente paga",
  "F-ce138012": "Confirmar um pedido não reduz o crédito disponível",
  "F-54714ff7": "Mudar o preço de um produto não fica na auditoria",
  "F-4cf16c56": "Compra enviada não entra em “a receber”",
  "F-35ca1fbe": "Recebimento parcial de transferência soma 251 ao estoque, e não 249",
  "F-5f932ad5": "Vendedor passa da checagem de permissão do limite de crédito do cliente",
  "F-d229c160": "A tela de rotas cai na segunda metade de cada minuto (erro 503)",
  "F-c4ac4dcc": "Extrato do cliente não abre",
  "F-711794dc": "Desconto no pedido acima de 25% é aceito (administrador)",
  "F-684d2281": "Desconto no pedido acima de 10% é aceito (vendedor)",
  "F-53807bf3": "Desconto na linha acima de 25% é aceito (administrador)",
  "F-6b0a39ab": "Desconto na linha acima de 10% é aceito (vendedor)",
  "F-4c197b01": "Dá para pedir um pedido com data no passado",
  "F-9158a66f": "Dá para receber mais unidades do que foram pedidas",
  "F-dbe6e1b4": "Produto mostra 0 a receber com compras enviadas",
  "F-60e20078": "A lista de movimentos de estoque leva segundos para responder",
  "F-78927893": "Filtrar faturas por um único dia não acha nada",
  "F-55e7747e": "Lista de pedidos perde a segunda página ao filtrar por Confirmados",
  "F-f8bbdd3b": "Total no rodapé das faturas em aberto está errado",
  "F-983d45b5": "Busca de fornecedor não acha o nome em minúsculas",
  "F-f7b1b5b8": "Ordenar produtos por preço sai fora de ordem",
  "F-265af9b9": "Total das faturas muda a cada página",
  "F-8ec65d60": "Relatório de atraso: a faixa d30 do cliente C-0040 está errada",
  "F-1c8fd386": "Relatório de atraso: a faixa d60 do cliente C-0040 está errada",
  "F-4bc35167": "Relatório de exposição de crédito ignora pedidos confirmados",
  "F-fd301a03": "Relatório de exposição de crédito mostra crédito demais disponível",
  "F-1aa57b03": "Vendas do mês contam pedidos demais",
  "F-c1ee56b4": "Vendas do mês somam receita demais",
  "F-acfe1c6c": "Fatura só com nota de crédito aparece como parcialmente paga, e a especificação não diz se está certo",
};

/** Rules of the specification, keyed by the title the robot wrote. */
export const RULES: Record<string, string> = {
  "Available credit is limit - unpaid balances - confirmed orders": "Crédito disponível é o limite menos saldos em aberto e pedidos confirmados",
  "Payments never exceed what is due": "O pago nunca passa do devido",
  "Status follows balance, due date and payments": "A situação segue o saldo, o vencimento e os pagamentos",
  "Invoice total equals the order total": "O total da fatura é igual ao do pedido",
  "Line total is quantity x price x (1 - discount)": "Total da linha é quantidade x preço x (1 - desconto)",
  "Order total is lines - order discount + freight": "Total do pedido é linhas menos desconto do pedido mais frete",
  "Posting a count sets the stock to what was counted": "Lançar uma contagem deixa o estoque igual ao contado",
  "Cancelling releases stock; confirming is refused when a condition fails": "Cancelar libera o estoque; confirmar é recusado quando falta uma condição",
  "An order runs to delivery, return and payment with its effects everywhere": "O pedido vai até entrega, devolução e pagamento, com efeito em todo lugar",
  "A price change keeps order lines; new records are found": "Mudar preço não altera linhas de pedidos; registros novos aparecem",
  "A purchase reaches stock, receipts and on order": "A compra chega ao estoque, aos recebimentos e ao “a receber”",
  "A transfer moves what was actually received": "A transferência move o que foi de fato recebido",
  "sales is only offered, and only allowed, their own actions on customers": "Vendedor só vê e só faz as próprias ações em clientes",
  "The server fails to answer /route-board": "O servidor não responde em /route-board",
  "The server fails to answer /customers/ID/statement": "O servidor não responde em /customers/ID/statement",
  "Order discount of admin stops at 25%": "Desconto no pedido do administrador vai até 25%",
  "Order discount of sales stops at 10%": "Desconto no pedido do vendedor vai até 10%",
  "Line discount of admin stops at 25%": "Desconto na linha do administrador vai até 25%",
  "Line discount of sales stops at 10%": "Desconto na linha do vendedor vai até 10%",
  "The requested date is not in the past": "A data pedida não pode estar no passado",
  "A receipt takes at most what is outstanding": "Um recebimento aceita no máximo o que falta",
  "On order is what is outstanding on sent purchase orders": "“A receber” é o que falta nas compras enviadas",
  "Every visit of a screen answers, the same way and without a noticeable wait": "Toda visita a uma tela responde, do mesmo jeito e sem demora perceptível",
  "Date ranges include both ends": "Intervalos de datas incluem as duas pontas",
  "Each filter lists exactly the matching records, with their totals": "Cada filtro lista exatamente os registros que batem, com os totais deles",
  "Text search ignores case and matches part of the value": "A busca ignora maiúsculas e acha parte do texto",
  "Columns sort numbers, dates and text in order": "Colunas ordenam números, datas e texto na ordem certa",
  "Foot totals cover all matching records": "Os totais do rodapé cobrem todos os registros filtrados",
  "Receivables ageing buckets by days past due": "O relatório de atraso separa por dias vencidos",
  "Exposure is unpaid invoices plus confirmed orders": "Exposição é faturas em aberto mais pedidos confirmados",
  "Sales by month: shipped orders by shipment date": "Vendas por mês: pedidos enviados, pela data de envio",
  "Is an invoice with only a credit note Open or Partially paid?": "Fatura só com nota de crédito fica Aberta ou Parcialmente paga?",
  "A screen does not open": "Uma tela não abre",
  "20 rows per page, every record once, page count is ceil(n/20)": "20 linhas por página, cada registro uma vez, e o número de páginas é n/20 arredondado para cima",
};

export const SECTIONS: Record<string, string> = {
  "Credit and invoices": "Crédito e faturas",
  Orders: "Pedidos",
  Purchasing: "Compras",
  "Profiles and permissions": "Perfis e permissões",
  Lists: "Listas",
  "What the reports count": "O que os relatórios contam",
};

export const MODULES: Record<string, string> = {
  home: "Início",
  administration: "Administração",
  customers: "Clientes",
  orders: "Pedidos",
  returns: "Devoluções",
  products: "Produtos",
  inventory: "Estoque",
  purchasing: "Compras",
  finance: "Financeiro",
  logistics: "Entregas",
  reports: "Relatórios",
};

export const SCREENS: Record<string, string> = {
  dashboard: "Painel inicial", "my-profile": "Meu perfil", "change-password": "Trocar senha", "release-notes": "Notas da versão", search: "Busca",
  "user-list": "Usuários", "user-new": "Novo usuário", "user-record": "Usuário", "user-edit": "Editar usuário",
  "role-list": "Perfis de acesso", "role-record": "Perfil de acesso", "audit-list": "Auditoria", "audit-entry": "Registro de auditoria",
  settings: "Configurações", branches: "Filiais",
  "customer-list": "Clientes", "customer-new": "Novo cliente", "customer-record": "Ficha do cliente", "customer-edit": "Editar cliente",
  "contact-new": "Novo contato", "customer-credit": "Crédito do cliente", "customer-statement": "Extrato do cliente",
  "order-list": "Pedidos", "order-new": "Novo pedido", "order-record": "Pedido", "order-edit": "Editar pedido",
  "order-line-new": "Nova linha do pedido", "order-line-edit": "Editar linha do pedido", "order-cancel": "Cancelar pedido",
  "order-picking": "Separação do pedido", "order-ship": "Enviar pedido",
  "return-request": "Pedir devolução", "return-list": "Devoluções", "return-record": "Devolução", "return-receive": "Receber devolução",
  "product-list": "Produtos", "product-new": "Novo produto", "product-record": "Ficha do produto", "product-edit": "Editar produto",
  "product-price": "Preço do produto", "category-list": "Categorias", "category-record": "Categoria",
  "stock-list": "Estoque disponível", "movement-list": "Movimentos de estoque", "stock-adjust": "Ajuste de estoque",
  "warehouse-list": "Armazéns", "warehouse-record": "Armazém", "location-record": "Endereço de estoque",
  "transfer-list": "Transferências", "transfer-new": "Nova transferência", "transfer-record": "Transferência", "transfer-receive": "Receber transferência",
  "count-list": "Contagens", "count-new": "Nova contagem", "count-record": "Contagem", "count-enter": "Lançar contagem",
  "supplier-list": "Fornecedores", "supplier-new": "Novo fornecedor", "supplier-record": "Ficha do fornecedor", "supplier-edit": "Editar fornecedor",
  "purchase-order-list": "Ordens de compra", "purchase-order-new": "Nova ordem de compra", "purchase-order-record": "Ordem de compra",
  "purchase-order-line-new": "Nova linha de compra", "purchase-order-receive": "Receber compra",
  "receipt-list": "Recebimentos", "receipt-record": "Recebimento", "reorder-list": "Reposição",
  "invoice-list": "Faturas", "invoice-record": "Fatura", "invoice-pay": "Pagar fatura", "payment-list": "Pagamentos",
  "payment-record": "Pagamento", "credit-note-list": "Notas de crédito", "credit-note-record": "Nota de crédito",
  "delivery-list": "Entregas", "delivery-record": "Entrega", "delivery-schedule": "Agendar entrega", "delivery-outcome": "Resultado da entrega",
  "route-board": "Quadro de rotas", "vehicle-list": "Veículos", "vehicle-new": "Novo veículo", "vehicle-record": "Veículo",
  "vehicle-edit": "Editar veículo", "vehicle-maintenance": "Manutenção do veículo",
  "driver-list": "Motoristas", "driver-record": "Motorista", "driver-licence": "Habilitação do motorista",
  "report-sales-by-month": "Vendas por mês", "report-sales-by-customer": "Vendas por cliente", "report-sales-by-rep": "Vendas por vendedor",
  "report-sales-by-branch": "Vendas por filial", "report-sales-by-product": "Vendas por produto", "report-margin": "Margem",
  "report-discounts": "Descontos", "report-order-pipeline": "Pedidos em andamento", "report-returns": "Relatório de devoluções",
  "report-receivables-ageing": "Contas a receber por atraso", "report-overdue": "Vencidas", "report-credit-exposure": "Exposição de crédito",
  "report-payments-by-method": "Pagamentos por forma", "report-expected-receipts": "Recebimentos previstos",
  "report-stock-valuation": "Valor do estoque", "report-slow-stock": "Estoque parado", "report-transfer-shortages": "Faltas em transferências",
  "report-purchases-by-supplier": "Compras por fornecedor", "report-supplier-delivery": "Entregas de fornecedores", "report-fleet-costs": "Custos da frota",
};

export const PROBLEMS_NOBODY_PLANTED: Record<string, string> = {
  X1: "Editar um pedido aceita data pedida no passado",
  X2: "Criar uma contagem de estoque não fica na auditoria",
  X3: "8 de 1.357 linhas de pedido arredondam 1 centavo errado (ponto flutuante)",
  X4: "A fatura INV-00346 recebeu mais do que o saldo (dado gerado)",
};

export const ENV_NAMES = { production: "produção", staging: "homologação", development: "desenvolvimento" } as const;

/** Whole values first, then patterns. Numbers stay as the system under test printed them. */
const VALUES: Record<string, string> = {
  "status = Paid": "situação = Paga",
  "status = Overdue": "situação = Vencida",
  "the action is written to the audit log": "a ação fica registrada na auditoria",
  "no new audit entry": "nenhum registro novo na auditoria",
  "no failed request (specification section 2)": "nenhuma requisição com falha (seção 2 da especificação)",
  "HTTP 200 and the screen content": "HTTP 200 e o conteúdo da tela",
  accepted: "aceito",
  "out of order": "fora de ordem",
  "totals change between pages": "os totais mudam de uma página para outra",
  "the same totals on every page": "os mesmos totais em todas as páginas",
  "price ascending across all pages": "preço em ordem crescente em todas as páginas",
  "the check can run to the end": "a verificação consegue ir até o fim",
};

const PATTERNS: [RegExp, string][] = [
  [/^available credit = (.+)$/, "crédito disponível = $1"],
  [/^available credit after confirming: (.+)$/, "crédito disponível depois de confirmar: $1"],
  [/^payments \+ credits <= (.+)$/, "pagamentos + créditos <= $1"],
  [/^(invoice|line|order) total = (.+)$/, "total $1 = $2"],
  [/^reserved stock after cancelling: (.+)$/, "estoque reservado depois de cancelar: $1"],
  [/^status after paying the balance: Paid$/, "situação depois de pagar o saldo: Paga"],
  [/^status after paying the balance: Partially paid$/, "situação depois de pagar o saldo: Parcialmente paga"],
  [/^on order after sending: (.+)$/, "a receber depois de enviar: $1"],
  [/^on order = (.+)$/, "a receber = $1"],
  [/^destination stock after a short receipt: (.+)$/, "estoque no destino depois de receber a menos: $1"],
  [/^sales is refused with (\d+)$/, "o vendedor é recusado com $1"],
  [/^GET (\S+) as (\S+): HTTP (\d+)$/, "GET $1 como $2: HTTP $3"],
  [/^discount (.+) is refused and nothing changes$/, "desconto de $1 é recusado e nada muda"],
  [/^requested yesterday is refused and nothing changes$/, "data de ontem é recusada e nada muda"],
  [/^receipt of one unit more than outstanding is refused and nothing changes$/, "receber uma unidade a mais é recusado e nada muda"],
  [/^answers within (\d+) ms \(usual screen: (\d+) ms\)$/, "responde em até $1 ms (tela comum: $2 ms)"],
  [/^(\d+) records$/, "$1 registros"],
  [/^0 records; (\d+) missing \(e\.g\. (\S+)\), 0 unexpected$/, "0 registros; faltam $1 (ex.: $2), nenhum sobrando"],
  [/^(\d+) pages of the filtered records$/, "$1 páginas com os registros filtrados"],
  [/^pages (\d+); asking for page 2 returns page 1$/, "páginas: $1; pedir a página 2 devolve a página 1"],
  [/^total of total = (.+)$/, "soma da coluna total = $1"],
  [/^"(.+)" finds (\S+) by name$/, "“$1” acha $2 pelo nome"],
  [/^0 results, (\d+) matching record\(s\) missing$/, "0 resultados, falta(m) $1 registro(s) que deveria(m) aparecer"],
  [/^out of order: (.+)$/, "fora de ordem: $1"],
  [/^(C-\d+): openOrders = (.+)$/, "$1: pedidos em aberto = $2"],
  [/^(C-\d+): available = (.+)$/, "$1: disponível = $2"],
  [/^(\d{4}-\d{2}): orders = (.+)$/, "$1: pedidos = $2"],
  [/^(\d{4}-\d{2}): revenue = (.+)$/, "$1: receita = $2"],
  [/^(C-\d+): (d\d+) = (.+)$/, "$1: $2 = $3"],
  [/^(\d+) invoice\(s\) with a credit note and no payment show "Partially paid" \(e\.g\. (\S+)\); the specification does not say whether a credit counts as paid$/,
    "$1 fatura(s) com nota de crédito e sem pagamento aparecem como “Partially paid” (ex.: $2); a especificação não diz se crédito conta como pago"],
  // What the system itself answered stays as it was printed.
  [/^HTTP (\d+ ?.*)$/s, "HTTP $1"],
];

/** `undefined` means there is no Portuguese for it, and the page shows the original marked as English. */
export function valuePt(value: string): string | undefined {
  if (VALUES[value]) return VALUES[value];
  const hit = PATTERNS.find(([pattern]) => pattern.test(value));
  if (!hit) return undefined;
  return value.replace(hit[0], hit[1]).replace(/^total (invoice|line|order)/, (_, w) => `total ${{ invoice: "da fatura", line: "da linha", order: "do pedido" }[w as "invoice"]}`);
}

type Body = Record<string, unknown>;
const ACTIONS: [RegExp, (id: string, body: Body) => string][] = [
  [/^counts\/new$/, (_, b) => `Comece uma contagem de estoque no armazém ${b.warehouseId}`],
  [/^orders\/new$/, (_, b) => `Crie um pedido para o cliente ${b.customerId}`],
  [/^orders\/([^/]+)\/lines\/new$/, (id, b) => `Adicione ${b.qty} do produto ${b.productId} ao pedido ${id}${b.discountPct ? ` com ${b.discountPct}% de desconto` : ""}`],
  [/^orders\/([^/]+)\/edit$/, (id, b) => `Edite o pedido ${id}: data pedida ${b.requestedDate}, desconto ${b.discountPct}%`],
  [/^orders\/([^/]+)\/confirm$/, (id) => `Confirme o pedido ${id}`],
  [/^orders\/([^/]+)\/cancel$/, (id) => `Cancele o pedido ${id}`],
  [/^orders\/([^/]+)\/ship$/, (id, b) => `Envie o pedido ${id} em ${b.shipDate}`],
  [/^orders\/([^/]+)\/return$/, (id, b) => `Peça a devolução de ${b.qty} do produto ${b.productId} do pedido ${id}`],
  [/^deliveries\/([^/]+)\/schedule$/, (id, b) => `Agende a entrega ${id} para ${b.date}`],
  [/^deliveries\/([^/]+)\/complete$/, (id) => `Marque a entrega ${id} como feita`],
  [/^returns\/([^/]+)\/receive$/, (id) => `Receba a devolução ${id}`],
  [/^invoices\/([^/]+)\/pay$/, (id, b) => `Pague ${b.amount} na fatura ${id}`],
  [/^products\/([^/]+)\/price$/, (id, b) => `Mude o preço do produto ${id} para ${b.price}`],
  [/^purchase-orders\/new$/, (_, b) => `Crie uma ordem de compra para o fornecedor ${b.supplierId}`],
  [/^purchase-orders\/([^/]+)\/lines\/new$/, (id, b) => `Adicione ${b.qty} do produto ${b.productId} à ordem de compra ${id}`],
  [/^purchase-orders\/([^/]+)\/send$/, (id) => `Envie a ordem de compra ${id} ao fornecedor`],
  [/^purchase-orders\/([^/]+)\/receive$/, (id, b) => `Receba ${Object.entries(b).filter(([k]) => k.startsWith("qty")).reduce((n, [, v]) => n + Number(v), 0)} unidades na ordem de compra ${id}`],
  [/^transfers\/new$/, (_, b) => `Crie uma transferência de ${b.qty} do produto ${b.productId} de ${b.from} para ${b.to}`],
  [/^transfers\/([^/]+)\/dispatch$/, (id) => `Despache a transferência ${id}`],
  [/^transfers\/([^/]+)\/receive$/, (id, b) => `Receba ${b.qty0} unidades da transferência ${id}`],
  [/^customers\/([^/]+)\/credit$/, (id) => `Tente mudar o limite de crédito do cliente ${id}`],
];

const envPt = (env: string) => ENV_NAMES[env as keyof typeof ENV_NAMES] ?? env;

export function stepPt(raw: string): { words: string; call?: string; english?: boolean } {
  const request = /^(?:GET|POST|PUT|DELETE) \/api\/(\S+)(?: (\{.*\}))?(?: -> HTTP (\d+))?/.exec(raw);
  if (request) {
    const [, path, json, status] = request;
    let words = `Envie uma requisição para /api/${path}`;
    for (const [pattern, say] of ACTIONS) {
      const match = pattern.exec(path!);
      if (match) {
        words = say(match[1] ?? "", json ? (JSON.parse(json) as Body) : {});
        break;
      }
    }
    return { words: status ? `${words} (o sistema recusa)` : words, call: raw };
  }
  let match = /^sign in (?:to (\w+) )?as (\S+)$/i.exec(raw);
  if (match) return { words: match[1] ? `Entre na ${envPt(match[1]).replace(/^desenvolvimento$/, "versão de desenvolvimento")} como ${match[2]}` : `Entre como ${match[2]}` };
  match = /^open (\S+)$/i.exec(raw);
  if (match) return { words: `Abra ${match[1]}` };
  match = /^Compare with the rule \(spec section (\S+?)(?: ([^)]*))?\): (.+)$/.exec(raw);
  if (match && RULES[match[3]!]) return { words: `Compare com a regra (seção ${match[1]} da especificação): ${RULES[match[3]!]}` };
  return { words: raw, english: true };
}
