import { ROLES, type Role } from './roles.ts';

/** The people who run the shop. */
const MANAGERS = ['OWNER', 'MANAGER'] as const satisfies readonly Role[];

/** The workshop: print operators and the people who run the shop. */
const PRODUCES = ['OWNER', 'MANAGER', 'PRINT_OPERATOR'] as const satisfies readonly Role[];

const SERVES_CUSTOMERS = ['OWNER', 'MANAGER', 'CASHIER'] as const satisfies readonly Role[];

/** The roles that take money: they open shifts and sell. */
const TAKES_PAYMENT = SERVES_CUSTOMERS;

/** Which roles may run each query and mutation. Every guarded resolver names its entry here. */
export const PERMISSIONS = {
  me: ROLES,
  users: ['OWNER'],
  /** How much each person sold this month, shown on the Staff page. */
  staffSales: ['OWNER'],
  createUser: ['OWNER'],
  updateUser: ['OWNER'],
  deactivateUser: ['OWNER'],
  auditLog: ['OWNER'],
  products: ROLES,
  product: ROLES,
  printPrices: ROLES,
  pricingSettings: ROLES,
  /** Field-level: shirt and print costs (margins) are hidden from other roles. */
  viewCost: MANAGERS,
  createProduct: MANAGERS,
  updateProduct: MANAGERS,
  setPrintPrice: MANAGERS,
  updatePricingSettings: MANAGERS,
  /** Everyone sees what is on the shelf; only Owner and Manager change it or read its history. */
  stock: ROLES,
  lowStock: ROLES,
  stockMovements: MANAGERS,
  receiveStock: MANAGERS,
  adjustStock: MANAGERS,
  /** The till needs customers too; print operators only see names on jobs. */
  customers: SERVES_CUSTOMERS,
  customer: SERVES_CUSTOMERS,
  createCustomer: SERVES_CUSTOMERS,
  updateCustomer: SERVES_CUSTOMERS,
  myShift: TAKES_PAYMENT,
  openShift: TAKES_PAYMENT,
  /** Your own shift; closing someone else's needs manageShifts. */
  closeShift: TAKES_PAYMENT,
  shift: TAKES_PAYMENT,
  /** Every shift: the list, and closing a shift someone forgot to close. */
  manageShifts: MANAGERS,
  createSale: TAKES_PAYMENT,
  /** Cashiers see only their own sales. */
  sales: TAKES_PAYMENT,
  sale: TAKES_PAYMENT,
  viewAllSales: MANAGERS,
  refundSale: MANAGERS,
  quotePrintOrder: TAKES_PAYMENT,
  /** Every print order: anyone at the till may take the balance or hand the order over. */
  printOrders: TAKES_PAYMENT,
  printOrder: TAKES_PAYMENT,
  createPrintOrder: TAKES_PAYMENT,
  addPrintOrderPayment: TAKES_PAYMENT,
  collectPrintOrder: TAKES_PAYMENT,
  /** Design uploads happen while taking a print order. */
  signUpload: TAKES_PAYMENT,
  /** Takings, margin, stock value and cash-ups. */
  report: MANAGERS,
  cancelPrintOrder: MANAGERS,
  /** Taking less than the usual 50% deposit up front. */
  lowerDeposit: MANAGERS,
  /** The production queue shows no prices, so print operators can use it. */
  printJobs: PRODUCES,
  printJob: PRODUCES,
  movePrintJob: PRODUCES,
  logSpoilage: PRODUCES,
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;
