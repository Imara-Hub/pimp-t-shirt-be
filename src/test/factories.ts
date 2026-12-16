import { signToken } from '../lib/jwt/jwt.ts';
import type { UserDoc } from '../modules/users/model.ts';
import { createUser } from '../modules/users/service.ts';
import type { Role } from '../shared/constants/roles.ts';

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
  const pin = overrides.pin ?? '1234';
  const user = await createUser(null, {
    name: overrides.name ?? `${role} ${sequence}`,
    phone: overrides.phone ?? `07${String(sequence).padStart(8, '0')}`,
    pin,
    role,
  });
  return { user, pin, token: signToken(user.id).token };
}
