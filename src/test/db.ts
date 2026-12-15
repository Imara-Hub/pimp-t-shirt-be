import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import { connectDb, disconnectDb } from '../config/db.ts';

/** Each test file gets its own database on the shared in-memory replica set, so files can run in parallel. */
function testDbUri(): string {
  const url = new URL(inject('mongoUri'));
  url.pathname = `/test-${randomUUID()}`;
  return url.toString();
}

const uri = testDbUri();

export async function connectTestDb(): Promise<void> {
  await connectDb(uri);
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

async function clearTestDb(): Promise<void> {
  const collections = await mongoose.connection.listCollections();
  await Promise.all(
    collections.map(({ name }) => mongoose.connection.collection(name).deleteMany({})),
  );
}

async function dropTestDb(): Promise<void> {
  await mongoose.connection.dropDatabase();
  await disconnectDb();
}

/** Call once at the top of a test file: own database, emptied before each test, dropped at the end. */
export function useTestDb(): void {
  beforeAll(connectTestDb);
  beforeEach(clearTestDb);
  afterAll(dropTestDb);
}
