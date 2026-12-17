import { isValidObjectId, mongo, type ClientSession, type HydratedDocument, type Model } from 'mongoose';
import { notFound } from '../errors/errors.ts';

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
