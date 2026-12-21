/**
 * `yarn backup`: saves the whole database as one file in the current folder; `yarn backup --out <folder>` saves it
 * there. `yarn restore <file>` puts it back.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../config/db.ts';
import { env } from '../config/env.ts';
import { createBackup, describeCounts } from '../lib/backup/backup.ts';

const outIndex = process.argv.indexOf('--out');
const outDir = outIndex === -1 ? '.' : process.argv[outIndex + 1];

if (!outDir) {
  console.error('Usage: yarn backup [--out <folder>]');
  process.exit(1);
}

await connectDb(env.MONGODB_URI);
try {
  const backup = await createBackup(mongoose.connection.db!);
  const summary = `${Math.ceil(backup.bytes.length / 1024)} KB · ${describeCounts(backup.counts)}`;
  writeFileSync(join(outDir, backup.fileName), backup.bytes);
  console.info(`Saved ${join(outDir, backup.fileName)} (${summary})`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
