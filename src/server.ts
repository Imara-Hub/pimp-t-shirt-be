import mongoose from 'mongoose';
import { createApp } from './app.ts';
import { connectDb, disconnectDb } from './config/db.ts';
import { env } from './config/env.ts';
import { fileLegacyCategories } from './modules/catalogue/categories.ts';
import { addStockedColours } from './modules/catalogue/service.ts';
import { releaseExpiredOnlineHolds } from './modules/online/service.ts';
import { dropOldPhoneIndex } from './modules/users/model.ts';

const app = createApp({ isDev: env.NODE_ENV !== 'production', trustProxy: env.TRUST_PROXY });

await connectDb(env.MONGODB_URI);
await dropOldPhoneIndex();
const filed = await fileLegacyCategories();
if (filed > 0) console.info(`[catalogue] Put ${filed} older product(s) in the Plain or Printed category`);
const addedColours = await addStockedColours();
if (addedColours > 0) console.info(`[catalogue] Added ${addedColours} colour(s) from stock rows to their products`);
// The driver reconnects by itself; the logs show when the shop could not save anything, and when it could again.
mongoose.connection.on('disconnected', () => console.error('[db] Connection lost: sales cannot be saved until it is back'));
mongoose.connection.on('reconnected', () => console.info('[db] Connection back'));

const server = app.listen(env.PORT, (error) => {
  if (error) {
    console.error(`[server] Cannot listen on port ${env.PORT}: ${error.message}`);
    void stop(1);
    return;
  }
  console.info(`[server] GraphQL ready at http://localhost:${env.PORT}/graphql`);
});

// Every minute: online-order holds the online shop never confirmed give their shirts back (e.g. it went down).
// Safe on several servers at once (see releaseExpiredOnlineHolds).
let releasing: Promise<unknown> | null = null;
const holdTimer = setInterval(() => {
  if (releasing) return;
  releasing = releaseExpiredOnlineHolds()
    .then((count) => {
      if (count > 0) console.info(`[online] Released ${count} expired online hold(s)`);
    })
    .catch((error: unknown) => console.error('[online] Releasing expired holds failed:', error))
    .finally(() => {
      releasing = null;
    });
}, 60_000);

/** Stops accepting requests, lets in-flight ones finish, then closes the DB connection. */
async function stop(exitCode: number): Promise<void> {
  clearInterval(holdTimer);
  await releasing;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectDb();
  process.exit(exitCode);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    console.info(`[server] ${signal} received, shutting down`);
    void stop(0);
  });
}

// Something went wrong outside any request: log it, then exit so the host starts a clean server.
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.once(event, (error: unknown) => {
    console.error(`[server] ${event}:`, error);
    process.exit(1);
  });
}
