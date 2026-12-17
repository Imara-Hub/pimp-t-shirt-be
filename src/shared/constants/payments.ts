/** How a customer can pay. A sale may split its total across several. */
export const PAYMENT_METHODS = ['CASH', 'MPESA', 'MIXX_BY_YAS', 'AIRTEL_MONEY', 'HALOPESA', 'BANK'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
