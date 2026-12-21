/** Where a design goes on the shirt. Each position is printed at most once per order. */
export const PRINT_POSITIONS = ['FRONT', 'BACK', 'SLEEVE'] as const;

export type PrintPosition = (typeof PRINT_POSITIONS)[number];

/** OPEN from the deposit until collected (Feature 11); CANCELLED frees the shirts and pays the money back. */
export const PRINT_ORDER_STATUSES = ['OPEN', 'COLLECTED', 'CANCELLED'] as const;

/** A ready order not picked up within this many days is flagged as uncollected. */
export const UNCOLLECTED_DAYS = 14;

export type PrintOrderStatus = (typeof PRINT_ORDER_STATUSES)[number];

/** Plain shirts, the DTF sheets the designs are printed on, the design fee, the rush fee. */
export const PRINT_LINE_KINDS = ['SHIRT', 'DTF_SHEETS', 'DESIGN_FEE', 'RUSH_FEE'] as const;

/** One DTF sheet is 57 × 100 cm of film. Fixed by the shop; whole sheets only. */
export const DTF_SHEET_PRICE = 15_000;

/** What a sheet costs the shop (film, ink, powder). Not known yet, so profit on printing is overstated. */
export const DTF_SHEET_COST = 0;

/** Most sheets one order can use. */
export const MAX_DTF_SHEETS = 100;

export type PrintLineKind = (typeof PRINT_LINE_KINDS)[number];

/** Share of the total taken up front unless the order says otherwise. */
export const DEFAULT_DEPOSIT_PERCENT = 50;

/** Where a print order is in the workshop, in order. */
export const PRINT_STAGES = ['WAITING', 'PRINTING', 'QUALITY_CHECK', 'READY'] as const;

export type PrintStage = (typeof PRINT_STAGES)[number];

/** The moves a job may make: forward one stage, or back to printing when the quality check fails. */
export const STAGE_MOVES: Record<PrintStage, readonly PrintStage[]> = {
  WAITING: ['PRINTING'],
  PRINTING: ['QUALITY_CHECK'],
  QUALITY_CHECK: ['READY', 'PRINTING'],
  READY: [],
};

/** Misprints can only happen while the shirts are on the press or being checked. */
export const MISPRINT_STAGES: readonly PrintStage[] = ['PRINTING', 'QUALITY_CHECK'];
