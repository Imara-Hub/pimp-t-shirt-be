/** Every kind of audited change. Each feature adds its own actions here. */
export const AUDIT_ACTIONS = [
  'USER_CREATED',
  'USER_UPDATED',
  'USER_DEACTIVATED',
  'USER_LOCKED',
  'LINK_CREATED',
  'LINK_CANCELLED',
  'PRODUCT_CREATED',
  'PRODUCT_UPDATED',
  'CATEGORY_CREATED',
  'CATEGORY_UPDATED',
  'PRINT_PRICE_SET',
  'PRICING_UPDATED',
  'STOCK_RECEIVED',
  'STOCK_ADJUSTED',
  'STOCK_SPOILED',
  'SALE_REFUNDED',
  'PRINT_ORDER_CANCELLED',
  'MISPRINT_LOGGED',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ENTITY_TYPES = ['USER', 'INVITE', 'PRODUCT', 'CATEGORY', 'PRINT_PRICE', 'PRICING', 'VARIANT', 'SALE', 'PRINT_ORDER'] as const;

export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

/** Shown as the actor when no user made the change (automatic lockout). */
export const SYSTEM_ACTOR_NAME = 'SYSTEM';
