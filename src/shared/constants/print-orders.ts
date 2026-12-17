/** Where a design goes on the shirt. Each position is printed at most once per order. */
export const PRINT_POSITIONS = ['FRONT', 'BACK', 'SLEEVE'] as const;

export type PrintPosition = (typeof PRINT_POSITIONS)[number];

/** OPEN from the deposit until collected (Feature 11); CANCELLED frees the shirts and pays the money back. */
export const PRINT_ORDER_STATUSES = ['OPEN', 'CANCELLED'] as const;

export type PrintOrderStatus = (typeof PRINT_ORDER_STATUSES)[number];

/** Shirts (each with its prints), the design fee, the rush fee. */
export const PRINT_LINE_KINDS = ['SHIRT', 'DESIGN_FEE', 'RUSH_FEE'] as const;

export type PrintLineKind = (typeof PRINT_LINE_KINDS)[number];

/** Share of the total taken up front unless the order says otherwise. */
export const DEFAULT_DEPOSIT_PERCENT = 50;
