/**
 * `yarn reset-pin 0754000000`: gives the Owner with this phone number a new random PIN and prints it.
 * For an Owner locked out of their own account; staff PINs are reset by the Owner on the Staff page.
 */
import { connectDb, disconnectDb } from '../config/db.ts';
import { env } from '../config/env.ts';
import { resetOwnerPin } from '../modules/users/service.ts';

const phone = process.argv[2];
if (!phone) {
  console.error('Usage: yarn reset-pin <owner phone number>');
  process.exit(1);
}

await connectDb(env.MONGODB_URI);
try {
  const { name, pin } = await resetOwnerPin(phone);
  console.info(`New PIN for ${name}: ${pin}\nLog in with it, then choose your own PIN on the Staff page.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
