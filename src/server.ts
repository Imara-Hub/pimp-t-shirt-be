import { createApp } from './app.ts';
import { connectDb, disconnectDb } from './config/db.ts';
import { env } from './config/env.ts';

const app = createApp({ isDev: env.NODE_ENV !== 'production', trustProxy: env.TRUST_PROXY });

await connectDb(env.MONGODB_URI);

const server = app.listen(env.PORT, (error) => {
  if (error) {
    console.error(`[server] Cannot listen on port ${env.PORT}: ${error.message}`);
    void stop(1);
    return;
  }
  console.info(`[server] GraphQL ready at http://localhost:${env.PORT}/graphql`);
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
