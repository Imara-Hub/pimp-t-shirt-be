import { expect, it } from 'vitest';
import { PERMISSIONS, type Permission } from '../shared/constants/permissions.ts';
import { ROLES, type Role } from '../shared/constants/roles.ts';
import { createTestUser } from './factories.ts';
import { errorCode, execute } from './graphql.ts';

interface GuardedOperation {
  permission: Permission;
  query: string;
  variables?: Record<string, unknown>;
}

/**
 * Checks each operation against the PERMISSIONS map: no token gives UNAUTHENTICATED, every role not
 * in the map gives FORBIDDEN, and every role in it gets past the guard. Needs useTestDb().
 */
export function itEnforcesPermissions(operations: GuardedOperation[]): void {
  for (const { permission, query, variables } of operations) {
    const allowed: readonly Role[] = PERMISSIONS[permission];

    it(`${permission}: UNAUTHENTICATED without a token`, async () => {
      expect(errorCode(await execute(query, { variables }))).toBe('UNAUTHENTICATED');
    });

    it.each(ROLES)(`${permission}: %s`, async (role) => {
      const { token } = await createTestUser(role);
      const code = errorCode(await execute(query, { token, variables }));
      if (allowed.includes(role)) {
        expect(code).not.toBeOneOf(['UNAUTHENTICATED', 'FORBIDDEN']);
      } else {
        expect(code).toBe('FORBIDDEN');
      }
    });
  }
}
