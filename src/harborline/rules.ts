/** Independent arithmetic from Harborline specification sections 2 and 4.
 * Monetary inputs and outputs are integer cents; discounts are basis points.
 */
export interface OrderLine {
  quantity: number;
  priceCents: number;
  discountBasisPoints: number;
}

function nonNegativeInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a non-negative safe integer`);
}

function discounted(cents: number, basisPoints: number): number {
  nonNegativeInteger(cents, "cents");
  nonNegativeInteger(basisPoints, "discount");
  if (basisPoints > 10_000) throw new RangeError("discount exceeds 100%");
  const numerator = BigInt(cents) * BigInt(10_000 - basisPoints);
  const result = (numerator + 5_000n) / 10_000n;
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("amount is too large");
  return Number(result);
}

export function lineTotalCents(line: OrderLine): number {
  nonNegativeInteger(line.quantity, "quantity");
  nonNegativeInteger(line.priceCents, "price");
  const product = line.quantity * line.priceCents;
  nonNegativeInteger(product, "line amount");
  return discounted(product, line.discountBasisPoints);
}

export function orderTotalCents(lines: OrderLine[], orderDiscountBasisPoints: number, freightCents: number, freeFreightThresholdCents: number): number {
  nonNegativeInteger(freightCents, "freight");
  nonNegativeInteger(freeFreightThresholdCents, "free freight threshold");
  const subtotal = lines.reduce((sum, line) => sum + lineTotalCents(line), 0);
  const net = discounted(subtotal, orderDiscountBasisPoints);
  const total = net + (lines.length === 0 || net >= freeFreightThresholdCents ? 0 : freightCents);
  nonNegativeInteger(total, "order total");
  return total;
}

export function invoiceStatus(balanceCents: number, dueDate: string, today: string, paidCents: number): "Paid" | "Overdue" | "Partially paid" | "Open" {
  nonNegativeInteger(balanceCents, "balance");
  nonNegativeInteger(paidCents, "paid");
  const pastDue = daysBetween(dueDate, today) > 0;
  if (balanceCents === 0) return "Paid";
  if (pastDue) return "Overdue";
  return paidCents > 0 ? "Partially paid" : "Open";
}

function dateValue(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new RangeError("date must be YYYY-MM-DD");
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) throw new RangeError("invalid date");
  return timestamp;
}

export function daysBetween(from: string, to: string): number {
  return (dateValue(to) - dateValue(from)) / 86_400_000;
}

export function ageingBucket(dueDate: string, today: string): "current" | "1-30" | "31-60" | "61-90" | "over-90" {
  const days = daysBetween(dueDate, today);
  if (days <= 0) return "current";
  if (days <= 30) return "1-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "over-90";
}

export function stockLevel(onHand: number, reorderPoint: number): "Out" | "Low" | "OK" {
  nonNegativeInteger(onHand, "on hand");
  nonNegativeInteger(reorderPoint, "reorder point");
  return onHand === 0 ? "Out" : onHand < reorderPoint ? "Low" : "OK";
}

export function pagesFor(total: number): number {
  nonNegativeInteger(total, "total");
  return Math.ceil(total / 20);
}
