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

export function isDbConnected(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
