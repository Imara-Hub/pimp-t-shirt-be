export const ROLES = ['OWNER', 'MANAGER', 'CASHIER', 'PRINT_OPERATOR'] as const;

export type Role = (typeof ROLES)[number];
