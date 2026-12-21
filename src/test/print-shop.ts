import { updatePricingSettings } from '../modules/catalogue/service.ts';
import { createCustomer } from '../modules/customers/service.ts';
import { receiveStock } from '../modules/stock/service.ts';
import type { UserDoc } from '../modules/users/model.ts';
import { createTestStock, type TestStock } from './factories.ts';

export interface PrintShop {
  shirt: TestStock;
  largeId: string;
  customerId: string;
}

/**
 * A shop ready for print orders: Navy blue round necks (10 M, 5 L) at 15,000 (cost 8,000), a 5,000 design fee and a
 * 7,000 rush fee, and one customer. DTF sheets are a fixed 15,000.
 */
export async function createPrintShop(manager: UserDoc): Promise<PrintShop> {
  const shirt = await createTestStock(manager, { price: 15_000, cost: 8_000, onHand: 10, colour: 'Navy blue', size: 'M' });
  const [large] = await receiveStock(manager, {
    productId: shirt.productId,
    colour: 'Navy blue',
    quantities: [{ size: 'L', quantity: 5 }],
  });
  if (!large) throw new Error('No L received.');
  await updatePricingSettings(manager, { designFee: 5_000, rushFee: 7_000 });
  const customer = await createCustomer({ name: 'Juma Ally', phone: '0712345678' });
  return { shirt, largeId: large.id, customerId: customer.id };
}

let requestCount = 0;

/** Two M and one L, printed A4 front and back on 4 DTF sheets: 3 × 15,000 + 4 × 15,000 + 5,000 design fee = 110,000; half paid in cash. */
export function printOrderInput(shop: PrintShop, overrides: Record<string, unknown> = {}) {
  requestCount += 1;
  return {
    clientRequestId: `order-${requestCount}-${Date.now()}`,
    customerId: shop.customerId,
    productId: shop.shirt.productId,
    colour: 'navy  BLUE',
    sizes: [
      { size: 'L', quantity: 1 },
      { size: 'M', quantity: 2 },
    ],
    placements: [
      { position: 'FRONT', printSize: 'A4' },
      { position: 'BACK', printSize: 'A4' },
    ],
    sheets: 4,
    dueDate: new Date(Date.now() + 7 * 24 * 3_600_000).toISOString(),
    payments: [{ method: 'CASH', amount: 55_000 }],
    ...overrides,
  };
}
