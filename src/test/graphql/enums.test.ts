import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../../shared/constants/audit.ts';
import { PRINT_SIZES, PRODUCT_TYPES, SIZES } from '../../shared/constants/catalogue.ts';
import { PAYMENT_METHODS } from '../../shared/constants/payments.ts';
import { PRINT_LINE_KINDS, PRINT_ORDER_STATUSES, PRINT_POSITIONS, PRINT_STAGES } from '../../shared/constants/print-orders.ts';
import { ROLES } from '../../shared/constants/roles.ts';
import { SALE_STATUSES } from '../../modules/sales/model.ts';
import { SHIFT_STATUSES } from '../../modules/shifts/model.ts';
import { ADJUST_REASONS, STOCK_REASONS } from '../../shared/constants/stock.ts';
import { execute } from '../graphql.ts';

/**
 * Each GraphQL enum must list exactly the values of its TypeScript constant. If they drift, a value
 * stored in the DB but missing from the enum makes every query that returns it fail.
 */
const ENUMS: [graphqlName: string, values: readonly string[]][] = [
  ['Role', ROLES],
  ['AuditAction', AUDIT_ACTIONS],
  ['AuditEntityType', AUDIT_ENTITY_TYPES],
  ['ProductType', PRODUCT_TYPES],
  ['PrintSize', PRINT_SIZES],
  ['Size', SIZES],
  ['StockReason', STOCK_REASONS],
  ['StockAdjustReason', ADJUST_REASONS],
  ['PaymentMethod', PAYMENT_METHODS],
  ['ShiftStatus', SHIFT_STATUSES],
  ['SaleStatus', SALE_STATUSES],
  ['PrintPosition', PRINT_POSITIONS],
  ['PrintOrderStatus', PRINT_ORDER_STATUSES],
  ['PrintLineKind', PRINT_LINE_KINDS],
  ['PrintStage', PRINT_STAGES],
];

describe('GraphQL enums match the TypeScript constants', () => {
  it.each(ENUMS)('%s', async (name, values) => {
    const result = await execute<{ __type: { enumValues: { name: string }[] } | null }>(
      'query ($name: String!) { __type(name: $name) { enumValues { name } } }',
      { variables: { name } },
    );
    const graphqlValues = result.data?.__type?.enumValues.map((value) => value.name) ?? [];
    expect([...graphqlValues].sort()).toEqual([...values].sort());
  });
});
