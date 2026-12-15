import { isValidObjectId, mongo } from 'mongoose';
import { z } from 'zod';
import { notFound } from '../../lib/errors/errors.ts';
import { hashPin } from '../../lib/pin/pin.ts';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import { ROLES } from '../../shared/constants/roles.ts';
import { pinSchema } from '../../shared/schemas/pin.ts';
import { tzPhoneSchema } from '../../shared/schemas/phone.ts';
import { UserModel, type UserDoc } from './model.ts';

const nameSchema = z.string().trim().min(1, 'is required').max(80, 'must be at most 80 characters');

const createUserSchema = z.object({
  name: nameSchema,
  phone: tzPhoneSchema,
  pin: pinSchema,
  role: z.enum(ROLES),
});

const updateUserSchema = z
  .object({
    name: nameSchema.nullish(),
    phone: tzPhoneSchema.nullish(),
    pin: pinSchema.nullish(),
    role: z.enum(ROLES).nullish(),
    active: z.boolean().nullish(),
  })
  .refine((input) => Object.values(input).some((value) => value != null), 'nothing to update');

interface FirstOwnerInput {
  name: string;
  phone: string;
  pin: string;
}

export function listUsers(): Promise<UserDoc[]> {
  return UserModel.find().sort({ active: -1, name: 1 }).collation({ locale: 'en', strength: 2 }).exec();
}

export async function createUser(input: unknown): Promise<UserDoc> {
  const { pin, ...data } = parseInput(createUserSchema, input);
  const pinHash = await hashPin(pin);
  return withUniquePhone(() => UserModel.create({ ...data, pinHash }));
}

/** Used once, by the seed script, to bootstrap the shop. Refuses if any Owner exists. */
export async function createFirstOwner(input: FirstOwnerInput): Promise<UserDoc> {
  if (await UserModel.exists({ role: 'OWNER' })) {
    throw new Error('An Owner already exists. Create other staff from the app.');
  }
  return createUser({ ...input, role: 'OWNER' });
}

export async function updateUser(actor: UserDoc, id: string, input: unknown): Promise<UserDoc> {
  const changes = parseInput(updateUserSchema, input);
  const user = await findUser(id);

  if (changes.active === false && user.id === actor.id) {
    throw fieldError('active', 'You cannot deactivate your own account.');
  }
  const losesOwner =
    user.role === 'OWNER' &&
    user.active &&
    (changes.active === false || (changes.role != null && changes.role !== 'OWNER'));
  if (losesOwner && !(await hasOtherActiveOwner(user))) {
    throw fieldError(
      changes.active === false ? 'active' : 'role',
      'The shop must keep at least one active Owner.',
    );
  }

  if (changes.name != null) user.name = changes.name;
  if (changes.phone != null) user.phone = changes.phone;
  if (changes.role != null) user.role = changes.role;
  if (changes.active != null) user.active = changes.active;
  if (changes.pin != null) {
    user.pinHash = await hashPin(changes.pin);
    user.failedPinAttempts = 0;
    user.lockedUntil = null;
  }
  return withUniquePhone(() => user.save());
}

export function deactivateUser(actor: UserDoc, id: string): Promise<UserDoc> {
  return updateUser(actor, id, { active: false });
}

async function findUser(id: string): Promise<UserDoc> {
  const user = isValidObjectId(id) ? await UserModel.findById(id) : null;
  if (!user) throw notFound('User');
  return user;
}

async function hasOtherActiveOwner(user: UserDoc): Promise<boolean> {
  const other = await UserModel.exists({ role: 'OWNER', active: true, _id: { $ne: user._id } });
  return other !== null;
}

/** Turns the unique-index violation on phone into a clear BAD_USER_INPUT. */
async function withUniquePhone(write: () => Promise<UserDoc>): Promise<UserDoc> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof mongo.MongoServerError && error.code === 11000) {
      throw fieldError('phone', 'A user with this phone number already exists.');
    }
    throw error;
  }
}
