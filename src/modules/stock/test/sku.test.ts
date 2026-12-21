import { describe, expect, it } from 'vitest';
import { buildSku, colourKey, tidyColour } from '../sku.ts';

describe('colours and SKUs', () => {
  it('tidies spacing but keeps the spelling as typed', () => {
    expect(tidyColour('  Navy    blue ')).toBe('Navy blue');
  });

  it('matches colours however they are typed', () => {
    expect(colourKey('Navy blue')).toBe('NAVY-BLUE');
    expect(colourKey(' navy-BLUE ')).toBe('NAVY-BLUE');
    expect(colourKey('Navy / Blue!')).toBe('NAVY-BLUE');
  });

  it('drops accents and gives an empty key for a colour with no letters or digits', () => {
    expect(colourKey('Crème')).toBe('CREME');
    expect(colourKey('---')).toBe('');
  });

  it('builds the SKU from code, colour and size', () => {
    expect(buildSku('RN1', 'NAVY-BLUE', 'XXL')).toBe('RN1-NAVY-BLUE-XXL');
  });
});
