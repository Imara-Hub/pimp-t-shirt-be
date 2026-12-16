import { describe, expect, it } from 'vitest';
import { auditChanges } from '../audit.ts';

describe('auditChanges', () => {
  it('keeps only fields whose value changed, as text', () => {
    expect(
      auditChanges([
        ['name', 'Asha', 'Asha'],
        ['active', true, false],
        ['role', null, 'CASHIER'],
        ['pin', null, null],
      ]),
    ).toEqual([
      { field: 'active', from: 'true', to: 'false' },
      { field: 'role', from: null, to: 'CASHIER' },
    ]);
  });
});
