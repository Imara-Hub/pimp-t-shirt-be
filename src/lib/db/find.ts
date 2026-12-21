import { isValidObjectId, mongo, Types, type ClientSession, type HydratedDocument, type Model } from 'mongoose';
import type { UserDoc } from '../../modules/users/model.ts';
import { notFound } from '../errors/errors.ts';
import { fieldError } from '../validation/validation.ts';

/** The document with this id, read in `session` if given; NOT_FOUND ("<entity> not found.") if the id is malformed or unknown. */
export async function findByIdOrThrow<T>(
  model: Model<T>,
  id: string,
  entity: string,
  session?: ClientSession,
): Promise<HydratedDocument<T>> {
  const doc = isValidObjectId(id) ? await model.findById(id).session(session ?? null) : null;
  if (!doc) throw notFound(entity);
  return doc;
}

/** True for MongoDB's duplicate-key error: an insert or update hit a unique index. */
export function isDuplicateKey(error: unknown): boolean {
  return error instanceof mongo.MongoServerError && error.code === 11000;
}

interface Owner {
  /** The field holding the id of the person the record belongs to. */
  field: string;
  actor: UserDoc;
  /** True for roles that see everyone's records. */
  seeAll: boolean;
}

/** Like findByIdOrThrow, but someone without `seeAll` gets NOT_FOUND for a record that is not theirs. */
export async function findVisibleOrThrow<T>(
  model: Model<T>,
  id: string,
  entity: string,
  { field, actor, seeAll }: Owner,
): Promise<HydratedDocument<T>> {
  const doc = await findByIdOrThrow(model, id, entity);
  const owner: unknown = doc.get(field);
  if (!seeAll && !(owner instanceof Types.ObjectId && owner.equals(actor._id))) throw notFound(entity);
  return doc;
}

/**
 * What an earlier attempt of the same request made, if anything. A request id used by someone else is refused, never
 * returned, so one person cannot read another's record by guessing ids.
 */
export async function findRequestRetry<T>(
  model: Model<T>,
  clientRequestId: string,
  { field, actor }: Pick<Owner, 'field' | 'actor'>,
): Promise<HydratedDocument<T> | null> {
  const doc = await model.findOne({ clientRequestId }).exec();
  const owner: unknown = doc?.get(field);
  if (doc && !(owner instanceof Types.ObjectId && owner.equals(actor._id))) {
    throw fieldError('clientRequestId', 'This request id was already used by someone else.');
  }
  return doc;
}

/** A list filter on the owner field: always the actor without `seeAll`, else the requested person, if any. */
export function ownerScope(field: string, actor: UserDoc, seeAll: boolean, requested: string | null | undefined) {
  if (!seeAll) return { [field]: actor._id };
  return requested ? { [field]: requested } : {};
}

/**
 * Runs a create at most once per client request: an earlier attempt's result is returned instead of running again,
 * and when two copies race, the loser (a duplicate key on the request id) returns the winner's result.
 */
export async function runOncePerRequest<T>(findEarlier: () => Promise<T | null>, run: () => Promise<T>): Promise<T> {
  const earlier = await findEarlier();
  if (earlier) return earlier;
  try {
    return await run();
  } catch (error) {
    const winner = isDuplicateKey(error) ? await findEarlier() : null;
    if (winner) return winner;
    throw error;
  }
}
