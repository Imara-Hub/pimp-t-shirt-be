import { signToken } from '../lib/jwt/jwt.ts';
import type { UserDoc } from '../modules/users/model.ts';
import { createProduct } from '../modules/catalogue/service.ts';
import { receiveStock } from '../modules/stock/service.ts';
import { createUser } from '../modules/users/service.ts';
import type { Role } from '../shared/constants/roles.ts';
import { needsSixDigits } from '../shared/schemas/pin.ts';

export interface TestUser {
  user: UserDoc;
  pin: string;
  token: string;
}

let sequence = 0;

/** Creates a staff account through the real service and returns a valid token for it. */
export async function createTestUser(
  role: Role,
  overrides: { name?: string; phone?: string; pin?: string } = {},
): Promise<TestUser> {
  sequence += 1;
  const pin = overrides.pin ?? (needsSixDigits(role) ? '123456' : '1234');
  const user = await createUser(null, {
    name: overrides.name ?? `${role} ${sequence}`,
    phone: overrides.phone ?? `07${String(sequence).padStart(8, '0')}`,
    pin,
    role,
  });
  return { user, pin, token: signToken(user).token };
}

export interface TestStock {
  productId: string;
  variantId: string;
  sku: string;
}

/** A product with `onHand` shirts of one colour and size on the shelf, made through the real services. */
export async function createTestStock(
  manager: UserDoc,
  options: { name?: string; price?: number; cost?: number; onHand?: number; colour?: string; size?: string } = {},
): Promise<TestStock> {
  const product = await createProduct(manager, {
    name: options.name ?? 'Classic round neck',
    type: 'ROUND_NECK',
    price: options.price ?? 15_000,
    cost: options.cost ?? 8_000,
    lowStockLevel: 2,
  });
  const [variant] = await receiveStock(manager, {
    productId: product.id,
    colour: options.colour ?? 'Black',
    quantities: [{ size: options.size ?? 'M', quantity: options.onHand ?? 10 }],
  });
  if (!variant) throw new Error('No variant received.');
  return { productId: product.id, variantId: variant.id, sku: variant.sku };
}
