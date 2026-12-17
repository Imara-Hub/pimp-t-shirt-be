import mongoose, { type QueryFilter } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { findByIdOrThrow } from '../../lib/db/find.ts';
import { appError, ErrorCode } from '../../lib/errors/errors.ts';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import { SIZES } from '../../shared/constants/catalogue.ts';
import { MISPRINT_STAGES, PRINT_STAGES, STAGE_MOVES, type PrintStage } from '../../shared/constants/print-orders.ts';
import { noteSchema } from '../../shared/schemas/note.ts';
import { quantitySchema } from '../../shared/schemas/quantity.ts';
import { applyStockMovement } from '../stock/service.ts';
import type { UserDoc } from '../users/model.ts';
import { PrintOrderModel, type PrintOrderDoc } from './model.ts';
import { actorStamp, findOpenOrder, stageEvent } from './service.ts';

const STAGE_LABELS: Record<PrintStage, string> = {
  WAITING: 'waiting',
  PRINTING: 'printing',
  QUALITY_CHECK: 'in quality check',
  READY: 'ready',
};

const moveSchema = z.object({ stage: z.enum(PRINT_STAGES), note: noteSchema.nullish() });

const spoilageSchema = z.object({
  size: z.enum(SIZES),
  quantity: quantitySchema,
  reason: noteSchema.min(3, 'say what went wrong, in at least 3 characters'),
});

const jobsSchema = z.object({
  filter: z.object({ stage: z.enum(PRINT_STAGES).nullish(), overdueOnly: z.boolean().nullish() }).nullish(),
});

/** Past its due date and not ready yet. Only open orders are ever overdue. */
export function isOverdue(order: PrintOrderDoc, now = new Date()): boolean {
  return order.status === 'OPEN' && order.job.stage !== 'READY' && order.dueDate.getTime() < now.getTime();
}

/**
 * Moves the job to its next stage, or back to printing when the quality check fails (a note saying why is then
 * required). Any other move, or a move on a closed order, is refused.
 */
export async function movePrintJob(actor: UserDoc, id: string, input: unknown): Promise<PrintOrderDoc> {
  const { stage, note } = parseInput(moveSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const order = await findOpenOrder(id, session);
    const from = order.job.stage;
    if (!STAGE_MOVES[from].includes(stage)) {
      throw fieldError('stage', `${order.number} is ${STAGE_LABELS[from]}, so it cannot go to ${STAGE_LABELS[stage]}.`);
    }
    const failedCheck = from === 'QUALITY_CHECK' && stage === 'PRINTING';
    if (failedCheck && !note) throw fieldError('note', 'Say why it failed the check.');
    order.job.stage = stage;
    order.job.history.push(stageEvent(stage, actor, note ?? null));
    // Saved in the transaction, so two people moving the same job at once conflict and the second sees the new stage.
    await order.save({ session });
    return order;
  });
}

/**
 * Writes off shirts ruined in printing and replaces them from the shelf: the SPOILAGE movement takes them from the
 * unreserved stock, so the order keeps its full hold (INSUFFICIENT_STOCK when there is no spare). The waste is kept
 * on the job at its cost, and audited.
 */
export async function logSpoilage(actor: UserDoc, id: string, input: unknown): Promise<PrintOrderDoc> {
  const { size, quantity, reason } = parseInput(spoilageSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const order = await findOpenOrder(id, session);
    if (!MISPRINT_STAGES.includes(order.job.stage)) {
      throw appError(ErrorCode.BAD_USER_INPUT, `${order.number} is ${STAGE_LABELS[order.job.stage]}: misprints are logged while printing or checking.`);
    }
    const line = order.lines.find((candidate) => candidate.kind === 'SHIRT' && candidate.size === size);
    if (!line?.variantId || !line.sku) throw fieldError('size', `${order.number} has no ${size} shirts.`);
    if (quantity > line.quantity) {
      throw fieldError('quantity', `${order.number} has only ${line.quantity} ${size} shirts.`);
    }
    await applyStockMovement(session, {
      variantId: line.variantId.toString(),
      reason: 'SPOILAGE',
      quantity,
      actor,
      note: `Misprint on ${order.number}: ${reason}`,
    });
    const wasteCost = line.costAtSale * quantity;
    order.job.misprints.push({ size, sku: line.sku, quantity, reason, wasteCost, ...actorStamp(actor) });
    await order.save({ session });
    await recordAudit(
      {
        actor,
        action: 'MISPRINT_LOGGED',
        entityType: 'PRINT_ORDER',
        entityId: order._id,
        changes: auditChanges([
          ['number', null, order.number],
          ['sku', null, line.sku],
          ['quantity', null, quantity],
          ['wasteCost', null, wasteCost],
        ]),
        reason,
      },
      session,
    );
    return order;
  });
}

/** The workshop queue: open orders, rush first, then the earliest due. */
export async function listPrintJobs(input: unknown, now = new Date()): Promise<PrintOrderDoc[]> {
  const { filter } = parseInput(jobsSchema, input);
  const query: QueryFilter<PrintOrderDoc> = { status: 'OPEN' };
  if (filter?.stage) query['job.stage'] = filter.stage;
  if (filter?.overdueOnly) query.dueDate = { $lt: now };
  const orders = await PrintOrderModel.find(query).sort({ rush: -1, dueDate: 1, _id: 1 }).exec();
  return filter?.overdueOnly ? orders.filter((order) => isOverdue(order, now)) : orders;
}

export function getPrintJob(id: string): Promise<PrintOrderDoc> {
  return findByIdOrThrow(PrintOrderModel, id, 'Print job');
}
