/** T-shirt styles the shop sells. */
export const PRODUCT_TYPES = ['ROUND_NECK', 'POLO', 'V_NECK', 'OVERSIZED'] as const;

export type ProductType = (typeof PRODUCT_TYPES)[number];

/** Start of each product's code (RN1, PL2…), which later starts its SKUs (RN1-BLACK-M). */
export const PRODUCT_CODE_PREFIX: Record<ProductType, string> = {
  ROUND_NECK: 'RN',
  POLO: 'PL',
  V_NECK: 'VN',
  OVERSIZED: 'OS',
};

/** DTF print sizes, smallest first. */
export const PRINT_SIZES = ['A6', 'A5', 'A4', 'A3'] as const;

export type PrintSize = (typeof PRINT_SIZES)[number];


/** Shirt sizes, smallest first. */
export const SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'] as const;

export type Size = (typeof SIZES)[number];

/** The categories older products (made when a product was only Plain or Printed) are moved into. */
export const LEGACY_CATEGORY_NAMES = { PLAIN: 'Plain', PRINTED: 'Printed' } as const;

/** Most categories the shop can have. */
export const MAX_CATEGORIES = 50;

/** Most colours one product can have. */
export const MAX_PRODUCT_COLOURS = 30;
