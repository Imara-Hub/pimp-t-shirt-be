import mongoose, { type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { findByIdOrThrow } from '../../lib/db/find.ts';
import { fieldError, hasChanges, parseInput } from '../../lib/validation/validation.ts';
import { LEGACY_CATEGORY_NAMES, MAX_CATEGORIES } from '../../shared/constants/catalogue.ts';
import type { UserDoc } from '../users/model.ts';
import { CategoryModel, ProductModel, type CategoryDoc } from './model.ts';

/** A category's name: spaces tidied, 1 to 40 characters. */
const categoryNameSchema = z
  .string()
  .transform((name) => name.trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(1, 'is required').max(40, 'must be at most 40 characters'));

/** Two names are the same category when they match ignoring case and spaces ("T-shirts" = "t-shirts "). */
export const categoryKey = (name: string): string => name.trim().replace(/\s+/g, ' ').toUpperCase();

const listSchema = z.object({ includeInactive: z.boolean().nullish() });
const createSchema = z.object({ name: categoryNameSchema });
const updateSchema = z
  .object({ name: categoryNameSchema.nullish(), active: z.boolean().nullish() })
  .refine(hasChanges, 'nothing to update');

/** Categories by name, active only unless includeInactive. */
export function listCategories(input: unknown = {}): Promise<CategoryDoc[]> {
  const { includeInactive } = parseInput(listSchema, input);
  return CategoryModel.find(includeInactive ? {} : { active: true })
    .sort({ name: 1 })
    .collation({ locale: 'en', strength: 2 })
    .exec();
}

export function getCategory(id: string, session?: ClientSession): Promise<CategoryDoc> {
  return findByIdOrThrow(CategoryModel, id, 'Category', session);
}

/** The category a product is put in: it must exist and be on. Refused as a `categoryId` field error otherwise. */
export async function categoryForProduct(id: string, session: ClientSession): Promise<Types.ObjectId> {
  const category = mongoose.isValidObjectId(id) ? await CategoryModel.findById(id).session(session) : null;
  if (!category) throw fieldError('categoryId', 'is not a known category');
  if (!category.active) throw fieldError('categoryId', `${category.name} is switched off`);
  return category._id;
}

async function refuseTakenName(key: string, session: ClientSession, except?: Types.ObjectId): Promise<void> {
  const taken = await CategoryModel.exists({ key, ...(except ? { _id: { $ne: except } } : {}) }).session(session);
  if (taken) throw fieldError('name', 'is already used by another category');
}

export async function createCategory(actor: UserDoc, input: unknown): Promise<CategoryDoc> {
  const { name } = parseInput(createSchema, input);
  const key = categoryKey(name);
  return mongoose.connection.transaction(async (session) => {
    await refuseTakenName(key, session);
    if ((await CategoryModel.countDocuments().session(session)) >= MAX_CATEGORIES) {
      throw fieldError('name', `the shop can have at most ${MAX_CATEGORIES} categories`);
    }
    const [category] = await CategoryModel.create([{ name, key, active: true }], { session });
    if (!category) throw new Error('Category was not created.');
    await recordAudit(
      {
        actor,
        action: 'CATEGORY_CREATED',
        entityType: 'CATEGORY',
        entityId: category._id,
        changes: auditChanges([['name', null, category.name]]),
      },
      session,
    );
    return category;
  });
}

/**
 * Renames a category or switches it off or on. Its products are touched too (updatedAt), so the online shop's "what
 * changed" feed sends them again with the new name.
 */
export async function updateCategory(actor: UserDoc, id: string, input: unknown): Promise<CategoryDoc> {
  const changes = parseInput(updateSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const category = await getCategory(id, session);
    const audited = auditChanges([
      ['name', category.name, changes.name ?? category.name],
      ['active', category.active, changes.active ?? category.active],
    ]);
    if (audited.length === 0) return category;
    if (changes.name != null) {
      const key = categoryKey(changes.name);
      if (key !== category.key) await refuseTakenName(key, session, category._id);
      category.name = changes.name;
      category.key = key;
    }
    if (changes.active != null) category.active = changes.active;
    await category.save({ session });
    await ProductModel.updateMany({ categoryId: category._id }, { $set: { updatedAt: new Date() } }, { session });
    await recordAudit(
      { actor, action: 'CATEGORY_UPDATED', entityType: 'CATEGORY', entityId: category._id, changes: audited },
      session,
    );
    return category;
  });
}

/**
 * Products made when a product was only Plain or Printed get the category of that name (made when missing).
 * Safe to run any number of times and on several servers. Returns how many products were moved.
 */
export async function fileLegacyCategories(): Promise<number> {
  const products = ProductModel.collection;
  const waiting = await products.countDocuments({ categoryId: { $exists: false } });
  if (waiting === 0) return 0;
  let moved = 0;
  for (const [old, name] of Object.entries(LEGACY_CATEGORY_NAMES)) {
    const key = categoryKey(name);
    const category = await CategoryModel.findOneAndUpdate(
      { key },
      { $setOnInsert: { name, key, active: true } },
      { upsert: true, returnDocument: 'after' },
    );
    if (!category) continue;
    // Older products with no category at all were plain shirts.
    const match = old === 'PLAIN' ? { $in: ['PLAIN', null] } : old;
    const result = await products.updateMany(
      { categoryId: { $exists: false }, category: match },
      { $set: { categoryId: category._id, updatedAt: new Date() }, $unset: { category: '' } },
    );
    moved += result.modifiedCount;
  }
  return moved;
}
