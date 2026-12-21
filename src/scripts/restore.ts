/**
 * `yarn restore <backup file> --yes`: puts the database back as it was in a file made by `yarn backup`. Everything
 * saved since is lost. Without --yes it only says what the file holds.
 */
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../config/db.ts';
import { env } from '../config/env.ts';
import { describeCounts, readBackup, restoreBackup } from '../lib/backup/backup.ts';

const path = process.argv[2];
if (!path || path.startsWith('--')) {
  console.error('Usage: yarn restore <backup file> --yes');
  process.exit(1);
}

const file = readBackup(readFileSync(path));
const counts = Object.fromEntries(Object.entries(file.collections).map(([name, docs]) => [name, docs.length]));
console.info(`Backup from ${file.createdAt}: ${describeCounts(counts)}`);

if (!process.argv.includes('--yes')) {
  console.info(`Nothing changed. To replace these collections in ${env.MONGODB_URI.replace(/\/\/[^@]*@/, '//***@')} with the backup, add --yes.`);
  process.exit(0);
}

await connectDb(env.MONGODB_URI);
try {
  await restoreBackup(mongoose.connection.db!, file);
  console.info('Restored. Restart the server, and everyone logs in again.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
