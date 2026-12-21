import mongoose from 'mongoose';
import { createApp } from './app.ts';
import { connectDb, disconnectDb } from './config/db.ts';
import { env } from './config/env.ts';
import { alert, reportError } from './lib/alerts/alerts.ts';
import { dropOldPhoneIndex } from './modules/users/model.ts';

const app = createApp({ isDev: env.NODE_ENV !== 'production', trustProxy: env.TRUST_PROXY });

await connectDb(env.MONGODB_URI);
await dropOldPhoneIndex();
// The driver reconnects by itself; the Owner hears when the shop cannot save anything, and when it can again.
mongoose.connection.on('disconnected', () => void alert('Database connection lost', 'Sales cannot be saved until it is back.'));
mongoose.connection.on('reconnected', () => void alert('Database connection back'));

const server = app.listen(env.PORT, (error) => {
  if (error) {
    console.error(`[server] Cannot listen on port ${env.PORT}: ${error.message}`);
    void stop(1);
    return;
  }
  console.info(`[server] GraphQL ready at http://localhost:${env.PORT}/graphql`);
  // A start nobody planned (a crash, the host moving the server) shows up as one of these.
  if (env.NODE_ENV === 'production') void alert('Server started');
});

/** Stops accepting requests, lets in-flight ones finish, then closes the DB connection. */
async function stop(exitCode: number): Promise<void> {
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

// Something went wrong outside any request: tell the Owner, then exit so the host starts a clean server.
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.once(event, (error: unknown) => {
    void reportError(error).finally(() => process.exit(1));
  });
}
