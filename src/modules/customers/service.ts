import type { QueryFilter } from 'mongoose';
import { z } from 'zod';
import { findByIdOrThrow, isDuplicateKey } from '../../lib/db/find.ts';
import { findPage, pageArgs, type Page } from '../../lib/pagination/pagination.ts';
import { searchPattern, searchSchema } from '../../lib/search/search.ts';
import { fieldError, hasChanges, parseInput } from '../../lib/validation/validation.ts';
import { nameSchema } from '../../shared/schemas/name.ts';
import { noteSchema } from '../../shared/schemas/note.ts';
import { tzPhoneSchema } from '../../shared/schemas/phone.ts';
import { CustomerModel, type CustomerDoc } from './model.ts';

const createCustomerSchema = z.object({
  name: nameSchema,
  phone: tzPhoneSchema,
  note: noteSchema.nullish().transform((note) => note || null),
});

/** Leaving a field out (or null) keeps it; an empty note clears the note. */
const updateCustomerSchema = z
  .object({ name: nameSchema.nullish(), phone: tzPhoneSchema.nullish(), note: noteSchema.nullish() })
  .refine(hasChanges, 'nothing to update');

const listCustomersSchema = z.object({ search: searchSchema, ...pageArgs });

export async function listCustomers(input: unknown): Promise<Page<CustomerDoc>> {
  const { search, first, offset } = parseInput(listCustomersSchema, input);
  const query: QueryFilter<CustomerDoc> = search ? { $or: searchClauses(search) } : {};
  return findPage(CustomerModel, query, { first, offset });
}

/**
 * Name anywhere, or phone digits however they are typed: "0712 345", "712345" and "+255712345"
 * all find +255712345678.
 */
function searchClauses(search: string): QueryFilter<CustomerDoc>[] {
  const clauses: QueryFilter<CustomerDoc>[] = [{ name: searchPattern(search) }];
  const digits = search.replace(/\D/g, '').replace(/^(?:255)?0?/, '');
  if (digits.length >= 3) clauses.push({ phone: { $regex: digits } });
  return clauses;
}

export function getCustomer(id: string): Promise<CustomerDoc> {
  return findByIdOrThrow(CustomerModel, id, 'Customer');
}

export async function createCustomer(input: unknown): Promise<CustomerDoc> {
  const data = parseInput(createCustomerSchema, input);
  return saveCustomer(data.phone, () => CustomerModel.create(data));
}

export async function updateCustomer(id: string, input: unknown): Promise<CustomerDoc> {
  const changes = parseInput(updateCustomerSchema, input);
  const customer = await getCustomer(id);
  if (changes.name != null) customer.name = changes.name;
  if (changes.phone != null) customer.phone = changes.phone;
  if (changes.note != null) customer.note = changes.note || null;
  return saveCustomer(customer.phone, () => customer.save());
}

/** Runs the write; a phone already on file names the customer it belongs to, so staff can pick them instead. */
async function saveCustomer(phone: string, write: () => Promise<CustomerDoc>): Promise<CustomerDoc> {
  try {
    return await write();
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const existing = await CustomerModel.findOne({ phone }).exec();
    throw fieldError('phone', `This number already belongs to ${existing?.name ?? 'another customer'}.`);
  }
}
