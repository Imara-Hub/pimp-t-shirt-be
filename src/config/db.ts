import mongoose from 'mongoose';

export async function connectDb(uri: string): Promise<void> {
  await mongoose.connect(uri);

  // Transactions need a replica set (setName) or a sharded cluster (mongos answers "isdbgrid").
  const hello = await mongoose.connection.getClient().db('admin').command({ hello: 1 });
  if (typeof hello.setName !== 'string' && hello.msg !== 'isdbgrid') {
    console.warn(
      '[db] MongoDB is not running as a replica set: transactions (sales, payments, stock) will fail.',
    );
  }
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * True when every server in a MongoDB address is on this computer. `mongodb+srv://` always names servers elsewhere
 * (Atlas), so it is never local. Used to keep made-up demo data out of a live database.
 */
export function isLocalMongoUri(uri: string): boolean {
  const match = /^mongodb:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri);
  if (!match?.[1]) return false;
  return match[1].split(',').every((host) => LOCAL_HOSTS.has(host.replace(/:\d+$/, '').toLowerCase()));
}

export function isDbConnected(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
