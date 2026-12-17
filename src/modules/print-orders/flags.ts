import { UNCOLLECTED_DAYS } from '../../shared/constants/print-orders.ts';
import type { PrintOrderDoc } from './model.ts';

/** Ready for more than UNCOLLECTED_DAYS and still not picked up. */
export function isUncollected(order: PrintOrderDoc, now = new Date()): boolean {
  return order.status === 'OPEN' && order.readyAt !== null && order.readyAt.getTime() < uncollectedBefore(now).getTime();
}

/** Orders that became ready before this moment are uncollected. */
export function uncollectedBefore(now = new Date()): Date {
  return new Date(now.getTime() - UNCOLLECTED_DAYS * 24 * 3_600_000);
}

/** Past its due date and not ready yet. Only open orders are ever overdue. */
export function isOverdue(order: PrintOrderDoc, now = new Date()): boolean {
  return order.status === 'OPEN' && order.job.stage !== 'READY' && order.dueDate.getTime() < now.getTime();
}
