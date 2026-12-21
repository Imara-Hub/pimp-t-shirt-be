import { model, Schema, type ClientSession } from 'mongoose';

interface CounterRecord {
  /** What is being counted, e.g. `product:ROUND_NECK`. */
  _id: string;
  seq: number;
}

const counterSchema = new Schema<CounterRecord>(
  { _id: { type: String, required: true }, seq: { type: Number, required: true } },
  { collection: 'counters', versionKey: false },
);

const CounterModel = model<CounterRecord>('Counter', counterSchema);

/**
 * The next number in a named sequence (1, 2, 3…), in one atomic update, so two requests never get
 * the same number. Pass the transaction's session: if it aborts, the number is given back.
 */
export async function nextSequence(name: string, session: ClientSession): Promise<number> {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after', session },
  );
  if (!counter) throw new Error(`Counter ${name} was not updated.`);
  return counter.seq;
}

/** The next document number in a sequence, e.g. S-000001 for `nextNumber('sale', 'S', session)`. */
export async function nextNumber(name: string, prefix: string, session: ClientSession): Promise<string> {
  return `${prefix}-${String(await nextSequence(name, session)).padStart(6, '0')}`;
}
