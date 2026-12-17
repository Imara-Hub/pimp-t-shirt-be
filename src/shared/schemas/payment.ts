import { z } from 'zod';
import { PAYMENT_METHODS } from '../constants/payments.ts';
import { moneySchema } from './money.ts';

/** One payment as the till sends it. Cash has no transaction id: anything typed there is dropped. */
const paymentSchema = z
  .object({
    method: z.enum(PAYMENT_METHODS),
    amount: moneySchema.min(1, 'must be more than 0'),
    reference: z.string().trim().max(40).nullish(),
  })
  .transform(({ method, amount, reference }) => ({
    method,
    amount,
    reference: method === 'CASH' ? null : reference || null,
  }));

/** How the customer paid, split across methods. */
export const paymentsSchema = z.array(paymentSchema).max(6, 'split across at most 6 payments');

/** A new random id per attempt from the till; a repeat returns the first result instead of acting twice. */
export const clientRequestIdSchema = z.string().trim().min(8).max(64);

export function sumAmounts(payments: readonly { amount: number }[]): number {
  return payments.reduce((sum, payment) => sum + payment.amount, 0);
}
