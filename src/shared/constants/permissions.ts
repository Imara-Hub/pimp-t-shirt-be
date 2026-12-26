import { ROLES, type Role } from './roles.ts';

/** The people who run the shop. */
const MANAGERS = ['OWNER', 'MANAGER'] as const satisfies readonly Role[];

/** The workshop: print operators and the people who run the shop. */
const PRODUCES = ['OWNER', 'MANAGER', 'PRINT_OPERATOR'] as const satisfies readonly Role[];

const SERVES_CUSTOMERS = ['OWNER', 'MANAGER', 'CASHIER'] as const satisfies readonly Role[];

/** Only the Cashier takes money: sales, print orders and their payments, each through the Cashier's shift for the day. */
const TAKES_PAYMENT = ['CASHIER'] as const satisfies readonly Role[];

/** Which roles may run each query and mutation. Every guarded resolver names its entry here. */
export const PERMISSIONS = {
  me: ROLES,
  /** Everyone may choose a new PIN for themselves, proving the current one. */
  changeMyPin: ROLES,
  /** An Owner makes a new recovery code (the old one stops working), proving their PIN. */
  newRecoveryCode: ['OWNER'],
  users: ['OWNER'],
  /** How much each person sold this month, shown on the Staff page. */
  staffSales: ['OWNER'],
  /** The Owner adds someone with a PIN they choose... */
  createUser: ['OWNER'],
  /** ...or sends a one-time link so they choose their own (also for new PINs). */
  invites: ['OWNER'],
  inviteStaff: ['OWNER'],
  pinResetLink: ['OWNER'],
  cancelInvite: ['OWNER'],
  updateUser: ['OWNER'],
  deactivateUser: ['OWNER'],
  auditLog: ['OWNER'],
  products: ROLES,
  product: ROLES,
  pricingSettings: ROLES,
  /** Field-level: shirt and print costs (margins) are hidden from other roles. */
  viewCost: MANAGERS,
  createProduct: MANAGERS,
  importProducts: MANAGERS,
  updateProduct: MANAGERS,
  categories: ROLES,
  createCategory: MANAGERS,
  updateCategory: MANAGERS,
  updatePricingSettings: MANAGERS,
  /** Everyone sees what is on the shelf; only Owner and Manager change it or read its history. */
  stock: ROLES,
  lowStock: ROLES,
  stockMovements: MANAGERS,
  /** Shirts held for online orders (the online shop itself uses its key, not a role). */
  onlineHolds: MANAGERS,
  receiveStock: MANAGERS,
  receiveDelivery: MANAGERS,
  receiveDeliveries: MANAGERS,
  adjustStock: MANAGERS,
  /** The till needs customers too; print operators only see names on jobs. */
  customers: SERVES_CUSTOMERS,
  customer: SERVES_CUSTOMERS,
  createCustomer: SERVES_CUSTOMERS,
  updateCustomer: SERVES_CUSTOMERS,
  myShift: TAKES_PAYMENT,
  startShift: TAKES_PAYMENT,
  /** Counting the drawer at the end of the day. */
  closeShift: MANAGERS,
  shift: SERVES_CUSTOMERS,
  /** Every shift, not only your own. */
  manageShifts: MANAGERS,
  createSale: TAKES_PAYMENT,
  /** Cashiers see only their own sales. */
  sales: SERVES_CUSTOMERS,
  sale: SERVES_CUSTOMERS,
  viewAllSales: MANAGERS,
  refundSale: MANAGERS,
  quotePrintOrder: TAKES_PAYMENT,
  /** Every print order: any Cashier may take the balance or hand the order over. */
  printOrders: SERVES_CUSTOMERS,
  printOrder: SERVES_CUSTOMERS,
  createPrintOrder: TAKES_PAYMENT,
  addPrintOrderPayment: TAKES_PAYMENT,
  collectPrintOrder: TAKES_PAYMENT,
  /** Design uploads happen while taking a print order. */
  signUpload: TAKES_PAYMENT,
  /** Takings, margin, stock value and cash-ups. */
  report: MANAGERS,
  cancelPrintOrder: MANAGERS,
  /** The production queue shows no prices, so print operators can use it. */
  printJobs: PRODUCES,
  printJob: PRODUCES,
  movePrintJob: PRODUCES,
  logSpoilage: PRODUCES,
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;
