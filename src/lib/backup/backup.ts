import { gunzipSync, gzipSync } from 'node:zlib';
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;
type Db = mongoose.mongo.Db;

/** Bumped if the file layout ever changes, so an old restore never misreads a new file. */
const FORMAT = 1;

interface BackupFile {
  format: typeof FORMAT;
  createdAt: string;
  collections: Record<string, unknown[]>;
}

export interface Backup {
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** Documents per collection. */
  counts: Record<string, number>;
}

/** How many documents each collection holds, as one line: `sales 120, users 4`. */
export function describeCounts(counts: Record<string, number>): string {
  return Object.entries(counts)
    .map(([name, count]) => `${name} ${count}`)
    .join(', ');
}

/**
 * Every document of every collection, gzipped Extended JSON: dates, ids and numbers come back exactly as they were.
 * A shop's data is small, so it is read whole; indexes are not kept (the server builds them when it starts).
 */
export async function createBackup(db: Db, now = new Date()): Promise<Backup> {
  const names = (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray())
    .map(({ name }) => name)
    .filter((name) => !name.startsWith('system.'))
    .sort();
  const collections: Record<string, unknown[]> = {};
  for (const name of names) collections[name] = await db.collection(name).find().toArray();

  const file: BackupFile = { format: FORMAT, createdAt: now.toISOString(), collections };
  const bytes = new Uint8Array(gzipSync(EJSON.stringify(file, { relaxed: false })));
  const stamp = now.toISOString().slice(0, 16).replace(':', '-');
  return { fileName: `pimp-backup-${stamp}Z.json.gz`, bytes, counts: countOf(collections) };
}

function countOf(collections: Record<string, unknown[]>): Record<string, number> {
  return Object.fromEntries(Object.entries(collections).map(([name, docs]) => [name, docs.length]));
}

/** Reads a backup file, refusing anything that is not one. */
export function readBackup(bytes: Uint8Array): BackupFile {
  let file: unknown;
  try {
    file = EJSON.parse(gunzipSync(bytes).toString('utf8'), { relaxed: false });
  } catch {
    throw new Error('This is not a backup file (it should be a .json.gz made by yarn backup).');
  }
  // Read exactly (relaxed: false), the format number comes back as a BSON Int32.
  if (typeof file !== 'object' || file === null || !('format' in file) || Number(file.format) !== FORMAT || !('collections' in file)) {
    throw new Error(`This backup file is not in the format this version reads (format ${FORMAT}).`);
  }
  return file as BackupFile;
}

/**
 * Puts the database back as it was in the backup: every collection in the file is emptied and refilled, in one
 * transaction, so a failure part-way changes nothing. Collections not in the file are left alone.
 */
export async function restoreBackup(db: Db, file: BackupFile): Promise<Record<string, number>> {
  const client = mongoose.connection.getClient();
  await client.withSession((session) =>
    session.withTransaction(async () => {
      for (const [name, docs] of Object.entries(file.collections)) {
        const collection = db.collection(name);
        await collection.deleteMany({}, { session });
        if (docs.length > 0) await collection.insertMany(docs as mongoose.mongo.OptionalId<mongoose.mongo.Document>[], { session });
      }
    }),
  );
  return countOf(file.collections);
}
