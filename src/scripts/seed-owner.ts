import { connectDb, disconnectDb } from '../config/db.ts';
import { env } from '../config/env.ts';
import { createFirstOwner } from '../modules/users/service.ts';

const { OWNER_NAME, OWNER_PHONE, OWNER_PIN } = process.env;
if (!OWNER_NAME || !OWNER_PHONE || !OWNER_PIN) {
  console.error('Set OWNER_NAME, OWNER_PHONE and OWNER_PIN (in .env or the shell), then run again.');
  process.exit(1);
}

await connectDb(env.MONGODB_URI);
try {
  const owner = await createFirstOwner({ name: OWNER_NAME, phone: OWNER_PHONE, pin: OWNER_PIN });
  console.info(`Owner created: ${owner.name} (${owner.phone}). You can now remove OWNER_PIN from .env.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
