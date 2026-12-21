import { login } from '../modules/auth/service.ts';
import { UserModel } from '../modules/users/model.ts';
import { tzPhoneSchema } from '../shared/schemas/phone.ts';

/** An id no account has: logging in with it is like tapping a name that is gone. */
export const UNKNOWN_ID = '0123456789abcdef01234567';

/** The login input for the account with `phone` (any format), as the login page sends it after a tap. */
export async function loginInput(phone: string | null, pin: string): Promise<{ userId: string; pin: string }> {
  const user = phone ? await UserModel.findOne({ phone: tzPhoneSchema.parse(phone) }) : null;
  return { userId: user?.id ?? UNKNOWN_ID, pin };
}

/** Logs in the account with `phone` through the real service. */
export async function loginByPhone(phone: string | null, pin: string) {
  return login(await loginInput(phone, pin));
}
