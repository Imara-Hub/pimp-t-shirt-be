import { ROLES, type Role } from './roles.ts';

/** Which roles may run each query and mutation. Every guarded resolver names its entry here. */
export const PERMISSIONS = {
  me: ROLES,
  users: ['OWNER'],
  createUser: ['OWNER'],
  updateUser: ['OWNER'],
  deactivateUser: ['OWNER'],
  auditLog: ['OWNER'],
  products: ROLES,
  product: ROLES,
  printPrices: ROLES,
  pricingSettings: ROLES,
  /** Field-level: shirt and print costs (margins) are hidden from other roles. */
  viewCost: ['OWNER', 'MANAGER'],
  createProduct: ['OWNER', 'MANAGER'],
  updateProduct: ['OWNER', 'MANAGER'],
  setPrintPrice: ['OWNER', 'MANAGER'],
  updatePricingSettings: ['OWNER', 'MANAGER'],
  /** Everyone sees what is on the shelf; only Owner and Manager change it or read its history. */
  stock: ROLES,
  lowStock: ROLES,
  stockMovements: ['OWNER', 'MANAGER'],
  receiveStock: ['OWNER', 'MANAGER'],
  adjustStock: ['OWNER', 'MANAGER'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;
