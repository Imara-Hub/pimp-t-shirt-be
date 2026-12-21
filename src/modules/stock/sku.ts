/** How a typed colour is shown: outer spaces removed, inner runs of spaces made single. */
export function tidyColour(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

/**
 * The colour part of a SKU, which is also how colours are matched: "Navy blue", "navy-blue " and
 * "NAVY BLUE" are the same colour. Accents are dropped and anything not a letter or digit becomes "-".
 */
export function colourKey(colour: string): string {
  return colour
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "RN1", "NAVY-BLUE", "M" → "RN1-NAVY-BLUE-M". */
export function buildSku(productCode: string, key: string, size: string): string {
  return `${productCode}-${key}-${size}`;
}
