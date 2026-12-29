export type Role = 'sales' | 'warehouse' | 'purchasing' | 'finance' | 'admin';

export interface User { id: string; name: string; username: string; role: Role; branch: string; active: boolean; lastLogin: string; password: string }
export interface Branch { id: string; name: string; city: string }
export interface Contact { name: string; title: string; email: string; phone: string }
export interface Customer { id: string; name: string; branch: string; city: string; segment: string; creditLimit: number; termsDays: number; onHold: boolean; repId: string; createdOn: string; notes: string; contacts: Contact[] }
export interface Supplier { id: string; name: string; city: string; leadDays: number; rating: string; termsDays: number; contactName: string; email: string; active: boolean; notes: string }
export interface Category { id: string; name: string; aisle: string; handling: string }
export interface Product { id: string; sku: string; name: string; categoryId: string; unit: string; unitsPerCase: number; price: number; cost: number; weightKg: number; reorderPoint: number; reorderQty: number; supplierId: string; active: boolean }
export interface Warehouse { id: string; name: string; branch: string; city: string; palletCapacity: number; supervisor: string }
export interface Location { id: string; warehouseId: string; code: string; zone: string; type: string; maxUnits: number }
export interface Movement { id: string; date: string; productId: string; locationId: string; qty: number; type: string; ref: string; userId: string }
export interface OrderLine { productId: string; qty: number; price: number; discountPct: number }
export type OrderStatus = 'Draft' | 'Confirmed' | 'Shipped' | 'Delivered' | 'Cancelled';
export interface Order { id: string; date: string; customerId: string; branch: string; warehouseId: string; status: OrderStatus; discountPct: number; requestedDate: string; repId: string; customerRef: string; lines: OrderLine[]; shippedDate?: string; cancelReason?: string; holdsStock?: boolean }
export interface Invoice { id: string; orderId: string; customerId: string; branch: string; date: string; dueDate: string; total: number }
export interface Payment { id: string; invoiceId: string; branch: string; date: string; amount: number; method: string; reference: string; userId: string }
export interface CreditNote { id: string; invoiceId: string; returnId: string; branch: string; date: string; amount: number; reason: string }
export interface Return { id: string; orderId: string; customerId: string; branch: string; date: string; status: 'Requested' | 'Received' | 'Rejected'; reason: string; condition: string; lines: { productId: string; qty: number }[] }
export interface PoLine { productId: string; qty: number; cost: number; received: number }
export interface PurchaseOrder { id: string; supplierId: string; warehouseId: string; branch: string; date: string; expected: string; status: 'Draft' | 'Awaiting approval' | 'Sent' | 'Partially received' | 'Received' | 'Cancelled'; lines: PoLine[] }
export interface Receipt { id: string; poId: string; branch: string; date: string; userId: string; note: string; lines: { productId: string; qty: number }[] }
export interface Transfer { id: string; from: string; to: string; date: string; status: 'Draft' | 'In transit' | 'Received'; note: string; lines: { productId: string; sent: number; received: number }[] }
export interface Count { id: string; warehouseId: string; branch: string; date: string; status: 'Open' | 'Posted'; lines: { productId: string; locationId: string; system: number; counted: number | null }[] }
export interface Vehicle { id: string; plate: string; model: string; branch: string; capacityKg: number; status: 'Available' | 'In maintenance' | 'Retired'; odometer: number; nextService: string }
export interface Driver { id: string; name: string; branch: string; licenseClass: string; licenseExpiry: string; phone: string }
export interface Maintenance { id: string; vehicleId: string; date: string; type: string; cost: number; odometer: number }
export interface Delivery { id: string; orderId: string; branch: string; status: 'Unscheduled' | 'Scheduled' | 'Delivered' | 'Failed'; date: string; vehicleId: string; driverId: string; weightKg: number; signedBy: string; note: string }
export interface AuditEntry { id: string; at: string; userId: string; action: string; entity: string; entityId: string; detail: string }
export interface Settings { freightFlat: number; freightFreeFrom: number; returnWindowDays: number; poApprovalLimit: number; salesDiscountLimit: number }

export interface State {
  branches: Branch[]; users: User[]; customers: Customer[]; suppliers: Supplier[]; categories: Category[]; products: Product[];
  warehouses: Warehouse[]; locations: Location[]; movements: Movement[]; orders: Order[]; invoices: Invoice[]; payments: Payment[];
  creditNotes: CreditNote[]; returns: Return[]; purchaseOrders: PurchaseOrder[]; receipts: Receipt[]; transfers: Transfer[]; counts: Count[];
  vehicles: Vehicle[]; drivers: Driver[]; maintenance: Maintenance[]; deliveries: Delivery[]; audit: AuditEntry[]; settings: Settings;
}
